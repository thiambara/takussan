<?php

namespace App\Http\Controllers\Api\Me;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Me\ShowInterlocuteurOwnerProfileRequest;
use App\Http\Requests\Api\Me\UpdateOwnerTaxIdRequest;
use App\Http\Requests\Api\Me\UploadKycOwnerProfileRequest;
use App\Http\Resources\PropertyResource;
use App\Models\Document;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Services\Kyc\ProfilePieces;
use App\Services\Owners\InterlocuteurDuBailleur;
use App\Support\Masking;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\File\UploadedFile;

/**
 * TCK-257 — wizard-side endpoints to populate the freshly-claimed
 * OwnerProfile (post-invitation acceptance).
 *
 * Mirrors the SP onboarding controller (TCK-261) :
 *  - Mounted under `/api/me/profiles/{owner_profile}/...` so the route
 *    signature matches the wizard mental model and ownership check stays
 *    trivial.
 *  - KYC documents are persisted via `App\Models\Document` polymorph
 *    attached to the OwnerProfile (one Document row per (profile, kind),
 *    re-uploads replace the medialibrary file in-place).
 *  - Submission state is tracked in `OwnerProfile.metadata.kyc` so we
 *    avoid a dedicated migration just for `submitted_at` (the audit trail
 *    of agency-side review will live in the `KycDossier` model wired up
 *    by the validation/refus ticket — out of scope here).
 *
 * Storage choices (documented for future TCK-258 Agent reuse) :
 *  - `cni`   → `Document` polymorph, type=id_card.
 *  - `rib`   → `Document` polymorph, type=rib.
 *  - `ninea` → `Document` polymorph, type=ninea.
 *  - submission → `OwnerProfile.metadata.kyc.submitted_at` ; the list of documents is derived from the live `Document` rows (TCK-1026).
 */
class OwnerProfileController extends Controller
{
    /** Map upload `kind` to `App\Models\Enums\DocumentType`. */
    /**
     * POST /api/me/profiles/{owner_profile}/kyc/upload
     *
     * Multipart : `file` + `kind=cni|rib|ninea`. Idempotent per (profile, kind).
     */
    public function uploadKyc(UploadKycOwnerProfileRequest $request, OwnerProfile $owner_profile): JsonResponse
    {

        $validated = $request->validated();

        /** @var UploadedFile $file */
        $file = $validated['file'];
        $kind = (string) $validated['kind'];
        $type = UploadKycOwnerProfileRequest::KYC_KIND_TO_TYPE[$kind];

        // One Document per (profile, kind). Re-uploads replace the media
        // file in-place to keep `Document::activeVersion()` semantics
        // intact and avoid orphan files on disk.
        // TCK-1063 (P64.04) — vide aussi `verified_by`/`verified_at`, et journalise la vérification remplacée.
        $document = app(ProfilePieces::class)->upsert($owner_profile, $type, $request->user(), [
            'name' => $file->getClientOriginalName() ?: ucfirst($kind),
            'description' => null,
            'metadata' => ['kind' => $kind, 'source' => 'owner_onboarding_wizard'],
        ]);

        // TCK-1026 (P64.05) — pas de `clearMediaCollection()` avant : la collection `singleFile`
        // retire l'ancien fichier APRÈS l'ajout du nouveau, et un ajout qui échoue garde la pièce.
        $media = $document->addMedia($file->getRealPath())
            ->usingFileName($file->hashName())
            ->usingName($file->getClientOriginalName() ?: $kind)
            ->toMediaCollection('file');

        activity('Onboarding')
            ->performedOn($owner_profile)
            ->causedBy($request->user())
            ->withProperties([
                'kind' => $kind,
                'document_id' => $document->id,
                'media_id' => $media->id,
            ])
            ->event('owner_kyc_submitted')
            ->log('owner_kyc_submitted');

        return $this->json([
            'data' => [
                'id' => $document->id,
                'kind' => $kind,
                'type' => $type->value,
                'media_id' => $media->id,
                'file_name' => $document->name,
                'uploaded_at' => $this->instant($document->created_at),
            ],
        ], 201);
    }

    /**
     * POST /api/me/profiles/{owner_profile}/kyc/submit
     *
     * Marks the KYC as submitted (`submitted_at`). Non-blocking and idempotent.
     * No review status is set: no queue reads this dossier (TCK-685, P15.02).
     */
    public function submitKyc(Request $request, OwnerProfile $owner_profile): JsonResponse
    {
        $this->assertOwner($request, $owner_profile);
        // TCK-2753 (r2) — le dossier d'un bailleur parti ou suspendu est figé.
        $owner_profile->exigerEcrivable();

        $metadata = $owner_profile->metadata ?? [];
        $kyc = $metadata['kyc'] ?? [];
        $alreadySubmitted = ! empty($kyc['submitted_at']);
        // TCK-1026 (P64.05) — les pièces qui existent, lues sur les `Document` vivants du profil.
        $docs = $this->kycDocs($owner_profile);

        unset($kyc['status']);
        $kyc['submitted_at'] = $kyc['submitted_at'] ?? $this->instant(now());
        $metadata['kyc'] = $kyc;
        $owner_profile->forceFill(['metadata' => $metadata])->save();

        if (! $alreadySubmitted) {
            activity('Onboarding')
                ->performedOn($owner_profile)
                ->causedBy($request->user())
                ->withProperties([
                    'docs' => $docs,
                ])
                ->event('owner_kyc_submitted')
                ->log('owner_kyc_submitted');
        }

        return $this->json([
            'data' => [
                'id' => $owner_profile->id,
                'kyc' => [
                    'submitted_at' => $kyc['submitted_at'],
                    'docs' => $docs,
                ],
            ],
        ]);
    }

    /**
     * TCK-2612 — PATCH /api/me/owner-profiles/{owner_profile}/tax-id
     *
     * Le NINEA tapé (forme et titulaire jugés par {@see UpdateOwnerTaxIdRequest}), écrit dans `tax_id` — chiffré au repos,
     * hors du journal du modèle (TCK-601). La réponse ne porte que la forme masquée : le bailleur ne relit jamais son NINEA
     * en clair (ADR-0070 ; la valeur complète reste réservée à l'admin de l'agence et au super-admin, sous second facteur).
     * La trace dit qu'il a été saisi, jamais sa valeur.
     */
    public function updateTaxId(UpdateOwnerTaxIdRequest $request, OwnerProfile $owner_profile): JsonResponse
    {
        $owner_profile->forceFill(['tax_id' => (string) $request->validated('tax_id')])->save();

        activity('Onboarding')
            ->performedOn($owner_profile)
            ->causedBy($request->user())
            ->event('owner_tax_id_set')
            ->log('owner_tax_id_set');

        return $this->json(['data' => [
            'id' => $owner_profile->id,
            'tax_id_masked' => Masking::tail((string) $owner_profile->tax_id),
        ]]);
    }

    /**
     * GET /api/me/owner-profiles/{owner_profile}/properties
     *
     * Liste des biens pré-rattachés à l'Owner. Le schema `Property` lie
     * un bien à son propriétaire via `user_id` (User) et `agency_id` —
     * pas de FK directe `owner_profile_id` (volontaire : un même User
     * peut être bailleur dans plusieurs agences). On filtre donc par
     * `(user_id = $owner_profile->user_id AND agency_id = $owner_profile->agency_id)`.
     *
     * Spatie HasQueryBuilder pour `fields[]`, `filter[]`, `include=`, `sort=`.
     */
    public function properties(Request $request, OwnerProfile $owner_profile): JsonResponse
    {
        $this->assertOwner($request, $owner_profile);

        $base = Property::query()
            ->when($owner_profile->user_id !== null, fn (Builder $q) => $q->where('user_id', $owner_profile->user_id))
            ->when($owner_profile->user_id === null, fn (Builder $q) => $q->whereRaw('1 = 0'))
            ->when($owner_profile->agency_id !== null, fn (Builder $q) => $q->where('agency_id', $owner_profile->agency_id));

        $paginator = Property::buildQuery($base->with('media'), $request)
            ->defaultSort('-created_at')
            ->paginate($this->tailleDePage($request, 20));

        // TCK-1048 (P61.03) — la ligne passe par `PropertyResource` : sans `fields[properties]`,
        // spatie fait un `select *` et `$paginator->items()` rendait au bailleur gel plateforme,
        // suivi admin et bien de test, qu'aucune ressource n'émet. L'agence d'un `include=agency`
        // sort par sa projection publique (`buildAgency`), sans seuil des reversements (P61.02).
        return $this->paginated($paginator, PropertyResource::collection($paginator)->toArray($request));
    }

    /**
     * TCK-2838 — GET /api/me/owner-profiles/{owner_profile}/interlocuteur
     *
     * La personne qui, à l'agence, s'occupe du bailleur ({@see InterlocuteurDuBailleur}) : prénom, nom, rôle (un
     * code, le front le dit), téléphone public et WhatsApp, sous `fields[interlocuteur]`. `{data: null}` quand il
     * n'y a personne à montrer. Le titulaire du profil seul (`viewInterlocutor`, dans le FormRequest).
     */
    public function interlocutor(ShowInterlocuteurOwnerProfileRequest $request, OwnerProfile $owner_profile): JsonResponse
    {
        $interlocuteur = app(InterlocuteurDuBailleur::class)->pour($owner_profile);
        if ($interlocuteur === null) {
            return $this->json(['data' => null]);
        }

        return $this->json(['data' => ['source' => $interlocuteur['source']]
            + array_intersect_key($interlocuteur, array_flip($request->champs()))]);
    }

    /**
     * Authorize : only the Owner profile owner (or super_admin) may write.
     */
    protected function assertOwner(Request $request, OwnerProfile $owner_profile): void
    {
        $user = $request->user();
        if ($user === null) {
            abort(401);
        }

        if (method_exists($user, 'agitEnConsole') && $user->agitEnConsole()) {
            return;
        }

        if ((int) $owner_profile->user_id !== (int) $user->id) {
            throw new AuthorizationException(__('owners.onboarding.errors.not_owner'));
        }
    }

    /**
     * TCK-1026 (P64.05) — les sortes (`kind`) des pièces non supprimées du profil, dans l'ordre de
     * {@see UploadKycOwnerProfileRequest::KYC_KIND_TO_TYPE}. La sorte se lit sur le `type`, clé de l'`updateOrCreate`.
     *
     * @return list<string>
     */
    private function kycDocs(OwnerProfile $owner_profile): array
    {
        $types = Document::query()
            ->where('documentable_type', OwnerProfile::class)
            ->where('documentable_id', $owner_profile->id)
            ->pluck('type')
            ->map(fn ($type) => $type instanceof \BackedEnum ? $type->value : (string) $type)
            ->all();

        return array_keys(array_filter(
            UploadKycOwnerProfileRequest::KYC_KIND_TO_TYPE,
            fn ($type) => in_array($type->value, $types, true),
        ));
    }
}
