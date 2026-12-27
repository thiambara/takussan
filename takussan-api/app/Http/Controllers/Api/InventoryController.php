<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\DisputeInventoryRequest;
use App\Http\Requests\Api\SendInventoryOnsiteCodeRequest;
use App\Http\Requests\Api\UploadRoomPhotosInventoryRequest;
use App\Http\Requests\InventorySignRequest;
use App\Http\Requests\InventoryStoreRequest;
use App\Http\Requests\InventoryUpdateRequest;
use App\Http\Resources\InventoryResource;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Documents\ArchiveDuCoffre;
use App\Services\Inventory\IdentiteDesPieces;
use App\Services\Inventory\InventorySignatureService;
use App\Services\Lecture\InventairesLisibles;
use App\Services\Media\PdfImageEmbedder;
use App\Services\Media\PrivateMediaAccess;
use App\Services\Model\InventoryService;
use App\Services\Pdf\DocumentPdfService;
use App\Services\Pdf\PrintedIdentity;
use App\Services\Property\EtatPublicDuBien;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Symfony\Component\HttpFoundation\Response as SymfonyResponse;

class InventoryController extends Controller
{
    public function __construct(
        protected InventoryService $inventories,
        protected InventorySignatureService $signatures,
        protected DocumentPdfService $pdf,
        protected PdfImageEmbedder $embedder,
        protected PrivateMediaAccess $privateMedia,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        // TCK-3006 (ADR-0138) — la règle de la fiche, en SQL (`InventairesLisibles`), bien en
        // corbeille compris.
        $base = InventairesLisibles::restreindre(Inventory::query()->with(['lease', 'property']), $user);

        $paginator = Inventory::buildQuery($base, $request)
            ->defaultSort('-created_at')
            ->paginate();

        return $this->paginated($paginator, InventoryResource::collection($paginator)->toArray($request));
    }

    public function indexForProperty(Request $request, Property $property): JsonResponse
    {
        $this->authorize('view', $property);

        // TCK-3125 (P257.06, ADR-0138) — lire le bien n'ouvre pas ses états des lieux : la règle de la
        // fiche s'applique ici comme dans `index`.
        $base = InventairesLisibles::restreindre(Inventory::query()->where('property_id', $property->id), $request->user());

        $paginator = Inventory::buildQuery($base, $request)
            ->defaultSort('-conducted_at')
            ->paginate();

        return $this->paginated($paginator, InventoryResource::collection($paginator)->toArray($request));
    }

    public function store(InventoryStoreRequest $request): JsonResponse
    {
        $data = $request->validatedAvecInstants();

        $user = $request->user();

        // TCK-1070 (P62.04) — un bail absent reçoit le refus d'un bail que l'appelant ne gère pas.
        $lease = Lease::query()->find((int) $data['lease_id']);
        abort_if($lease === null, 403);
        $this->authorize('update', $lease);

        $inventory = $this->inventories->create($lease, $user, $data);

        return $this->json([
            'data' => InventoryResource::make($inventory)->resolve($request),
        ], 201);
    }

    public function show(Request $request, Inventory $inventory): JsonResponse
    {
        $this->authorize('view', $inventory);

        // TCK-596 — `room_photos` (URL signées, par pièce) et `can_sign_as` ne sortent qu'ici,
        // jamais dans `index` : une URL signée par ligne de liste n'a pas de lecteur.
        // TCK-2648 — les noms que la fiche sert sous `forViewer` (le locataire, le bailleur, qui a signé
        // et pour qui) : chargés ici, une requête par relation.
        $inventory->load(['lease.tenant', 'lease.landlord', 'tenant', 'property', 'media', 'tenantSignedVia', 'ownerSignedBy', 'ownerSignedOnBehalfOf', 'ownerSignedVia']);
        app(EtatPublicDuBien::class)->marquer([$inventory->property]);

        return $this->json([
            'data' => InventoryResource::make($inventory)
                ->forViewer($request->user(), $this->signatures)
                ->resolve($request),
        ]);
    }

    public function update(InventoryUpdateRequest $request, Inventory $inventory): JsonResponse
    {
        $this->authorize('update', $inventory);

        // TCK-076 AC5 — once signed, an inventory is immutable: PATCH returns
        // 409 with a clear message. Other non-draft states (pending_signature,
        // disputed) keep the historical 422 response from TCK-031.
        // TCK-3011 — la garde de l'écriture, une seule définition ; le service la rejuge sous verrou.
        InventoryService::assertDraft($inventory);

        $data = $request->validated();

        $presentKeys = [];
        foreach (array_keys($data) as $key) {
            if ($request->has($key)) {
                $presentKeys[$key] = true;
            }
        }

        $inventory = $this->inventories->update($inventory, $data, $presentKeys);

        return $this->json([
            'data' => InventoryResource::make($inventory)->resolve($request),
        ]);
    }

    public function submit(Request $request, Inventory $inventory): JsonResponse
    {
        $this->authorize('update', $inventory);
        $inventory = $this->inventories->submit($inventory, $request->user());

        return $this->json([
            'data' => InventoryResource::make($inventory)->resolve($request),
        ]);
    }

    /** TCK-3553 (ADR-0098, amendement du 2026-12-24 § 2) — le personnel reprend un état des lieux à moitié signé. */
    public function returnToDraft(Request $request, Inventory $inventory): JsonResponse
    {
        $this->authorize('returnToDraft', $inventory);
        $inventory = $this->inventories->returnToDraft($inventory, $request->user());

        return $this->json([
            'data' => InventoryResource::make($inventory)->resolve($request),
        ]);
    }

    /**
     * TCK-596 — toujours avec un tracé : `role` et `signature` sont requis (422 sinon). La branche
     * sans charge utile, qui marquait signé sans tracé ni empreinte et, pour un super-admin, les deux
     * parties d'un coup, a disparu avec `InventoryService::sign`.
     */
    public function sign(InventorySignRequest $request, Inventory $inventory): JsonResponse
    {
        $data = $request->validated();

        $inventory = $this->signatures->sign(
            $inventory,
            $request->user(),
            $data['role'],
            $data['signature'],
            // TCK-2646 (ADR-0098) — le code du locataire, quand le personnel recueille sa signature.
            $data['code'] ?? null,
            $request,
            versionLue: $data['expected_version'] ?? null,
        );

        return $this->json([
            'data' => InventoryResource::make($inventory)->resolve($request),
        ]);
    }

    /**
     * TCK-2646 (ADR-0098) — envoie au locataire le code qui l'authentifie sur l'appareil du membre du
     * personnel qui l'appelle. Le service est la garde : 403 hors du personnel habilité, 409 déjà
     * signé, 422 sans numéro vérifié au compte du locataire, 423 sous verrou, 429 avant 60 s.
     * TCK-2913 — de même pour le bailleur, avec `party=landlord`.
     */
    public function sendOnsiteCode(SendInventoryOnsiteCodeRequest $request, Inventory $inventory): JsonResponse
    {
        // TCK-2913 (ADR-0098, amendement A) — `party=landlord` : le code part au bailleur du bail ;
        // absent, au locataire (l'appel d'avant l'amendement).
        $sent = $this->signatures->sendOnsiteCode($inventory, $request->user(), $request->party(), $request->validated('expected_version'));

        return $this->json(['data' => $sent], 202);
    }

    public function downloadPdf(Request $request, Inventory $inventory): SymfonyResponse
    {
        $this->authorize('view', $inventory);

        // TCK-2655 — la condition est celle du modèle, que le coffre lit aussi pour lister.
        abort_code_unless(
            $inventory->pdfAvailable(),
            SymfonyResponse::HTTP_CONFLICT,
            'inventory.pdf_unsigned'
        );

        return $this->renderPdf($inventory);
    }

    /**
     * TCK-2770 — le rendu du PDF, après l'autorisation et la condition de signature : servi par
     * {@see self::downloadPdf()} et repris tel quel par l'archive du coffre
     * ({@see ArchiveDuCoffre}), qui a jugé l'entrée par la même règle.
     */
    public function renderPdf(Inventory $inventory): SymfonyResponse
    {
        // P130.02 (TCK-1250) — le bien supprimé (suppression douce) reste celui du bail : le gabarit
        // le lit, au lieu de rendre 500 sur `$property->id`. La policy a pu déjà charger la relation,
        // à `null` sous la portée `SoftDeletes` : `loadMissing` ne la relirait pas.
        if ($inventory->relationLoaded('property') && $inventory->property === null) {
            $inventory->unsetRelation('property');
        }
        $inventory->loadMissing(['lease', 'property' => fn ($q) => $q->withTrashed(), 'property.address', 'tenant']);
        // Make signature payloads temporarily visible so the Blade template
        // can embed them as <img src="data:..."> without leaking through any
        // JSON resource.
        $inventory->makeVisible(['tenant_signature_data', 'owner_signature_data']);

        // P140.02 (TCK-1792) — les identités du jour de la seconde signature, quand l'état des lieux
        // les a figées.
        // P234.06 (TCK-2315) — le bailleur est le propriétaire du bien (`owner`), en tête sa raison
        // sociale ; un état des lieux figé sans lui (l'instantané lisait `property->user`, toujours
        // nul) n'en imprime pas.
        ['tenant' => $tenant, 'landlord' => $landlord, 'property' => $property, 'agency' => $agency] = PrintedIdentity::restore($inventory->metadata, [
            'tenant' => $inventory->tenant,
            'landlord' => PrintedIdentity::frozenAbsent($inventory->metadata, 'landlord') ? null : $inventory->property?->owner,
            'property' => $inventory->property,
            'agency' => $inventory->property?->agency,
        ]);
        $landlordCompany = $landlord === null ? null : PrintedIdentity::landlordCompany(
            $inventory->metadata,
            OwnerProfile::companyNameOf($inventory->property?->user_id, $inventory->property?->agency_id),
        );

        $filename = sprintf('etat-des-lieux-%d.pdf', $inventory->id);

        return $this->pdf->stream('pdf.inventories.report', [
            'title' => 'État des lieux #'.$inventory->id,
            'document_label' => 'État des lieux',
            'inventory' => $inventory,
            'lease' => $inventory->lease,
            'property' => $property,
            'tenant' => $tenant,
            'landlord' => $landlord,
            'landlord_company' => $landlordCompany,
            'agency' => $agency,
            ...$this->groupRoomPhotos($inventory),
            'tenant_signature' => $inventory->tenant_signature_data,
            'owner_signature' => $inventory->owner_signature_data,
            'traceability_hash' => $this->signatures->traceabilityHash($inventory),
            'owner_signed_on_behalf' => $this->ownerSignedOnBehalf($inventory),
            // TCK-2646 (ADR-0098 §5) — la signature du locataire recueillie sur place, par code SMS.
            'tenant_signed_onsite' => $inventory->tenant_signature_method === Inventory::TENANT_METHOD_ONSITE_OTP
                ? __('inventories.pdf.signed_onsite', ['destination' => (string) $inventory->tenant_otp_destination])
                : null,
            // TCK-2913 (ADR-0098, amendement A §5) — de même pour la signature du bailleur.
            'owner_signed_onsite' => $inventory->owner_signature_method === Inventory::OWNER_METHOD_ONSITE_OTP
                ? __('inventories.pdf.signed_onsite', ['destination' => (string) $inventory->owner_otp_destination])
                : null,
            'filename' => $filename,
        ]);
    }

    /**
     * TCK-596 — « Signé par X pour le compte de Y » quand un membre du personnel a signé au titre du
     * mandat. `null` quand le bailleur a signé lui-même, ou pour un état des lieux antérieur.
     */
    protected function ownerSignedOnBehalf(Inventory $inventory): ?string
    {
        if ($inventory->owner_signed_on_behalf_of_user_id === null || $inventory->owner_signed_by_user_id === null) {
            return null;
        }

        $signer = User::query()->find($inventory->owner_signed_by_user_id);
        $landlord = User::query()->find($inventory->owner_signed_on_behalf_of_user_id);

        return __('inventories.pdf.signed_on_behalf_of', [
            'signer' => $signer?->getFullNameAttribute() ?? '—',
            'landlord' => $landlord?->getFullNameAttribute() ?? '—',
        ]);
    }

    /**
     * Les photos par pièce, en URI `data:` — jamais par URL : `room_photos` est une collection
     * PRIVÉE (TCK-538), que rien ne sert à dompdf. Une photo illisible est omise plutôt que de
     * faire échouer le PDF signé, et comptée : sa pièce le dit (TCK-3423).
     *
     * TCK-3812 — par rang de pièce, la photo suivant l'identifiant de la sienne ; une photo sans pièce sort sous
     * « Autres photos ». Un état des lieux figé avant les identifiants garde le document d'avant : par nom, et rien
     * d'autre.
     *
     * @return array{room_photos: array<int|string, list<string>>, missing_room_photos: array<int|string, int>, photos_by_name: bool, other_photos: list<string>, missing_other_photos: int}
     */
    protected function groupRoomPhotos(Inventory $inventory): array
    {
        $parNom = IdentiteDesPieces::figeSansIdentifiant($inventory);
        $rooms = IdentiteDesPieces::completer($inventory->rooms);
        $rangs = array_flip(array_map(fn ($room): string => (string) (is_array($room) ? $room['id'] : ''), $rooms));
        $grouped = [];
        $missing = [];
        $others = [];
        $missingOthers = 0;
        foreach ($inventory->getMedia('room_photos') as $media) {
            $room = $parNom
                ? (string) ($media->getCustomProperty('room_name') ?? 'Autres')
                : ($rangs[IdentiteDesPieces::deLaPhoto($rooms, $media)[0]['id'] ?? ''] ?? null);
            $dataUri = $this->embedder->dataUri($media);
            if ($dataUri === null) {
                $room === null ? $missingOthers++ : $missing[$room] = ($missing[$room] ?? 0) + 1;
            } elseif ($room === null) {
                $others[] = $dataUri;
            } else {
                $grouped[$room][] = $dataUri;
            }
        }

        return [
            'room_photos' => $grouped,
            'missing_room_photos' => $missing,
            'photos_by_name' => $parNom,
            'other_photos' => $others,
            'missing_other_photos' => $missingOthers,
        ];
    }

    public function dispute(DisputeInventoryRequest $request, Inventory $inventory): JsonResponse
    {

        $data = $request->validated();

        $inventory = $this->inventories->dispute($inventory, $data['reason'], $request->user());

        return $this->json([
            'data' => InventoryResource::make($inventory)->resolve($request),
        ]);
    }

    public function uploadRoomPhotos(UploadRoomPhotosInventoryRequest $request, Inventory $inventory): JsonResponse
    {
        // TCK-596 — même garde que `update`, AVANT toute écriture : le PDF d'un état des lieux est
        // recomposé au téléchargement, une photo ajoutée après signature changerait le document signé.
        InventoryService::assertDraft($inventory);

        $inventory = $this->inventories->addRoomPhotos($inventory, $request->file('photos'), $request->safe(['room_id', 'room_name', 'element_id', 'element_label']));

        return $this->json([
            'data' => $inventory->getMedia('room_photos')->map(fn ($m) => [
                'id' => $m->id,
                'room_id' => $m->getCustomProperty('room_id'),
                'element_id' => $m->getCustomProperty('element_id'),
                // URL d'API signée (TCK-538) : la collection est privée, `getUrl()` ne serait
                // servie par personne. La réponse est déjà autorisée (`update` sur l'inventaire).
                'url' => $this->privateMedia->signedUrl($m),
                'room_name' => $m->getCustomProperty('room_name'),
                // TCK-2646 — l'élément photographié, nul pour une vue de la pièce.
                'element_label' => $m->getCustomProperty('element_label'),
            ]),
        ]);
    }

    /**
     * TCK-596 — retire une photo de pièce, en brouillon seulement. Le média doit appartenir à CET
     * état des lieux et à la collection `room_photos` : sinon 404, sans dire s'il existe ailleurs.
     */
    public function destroyRoomPhoto(Request $request, Inventory $inventory, int $media): Response
    {
        $this->authorize('update', $inventory);

        $photo = $inventory->media()
            ->where('collection_name', 'room_photos')
            ->whereKey($media)
            ->firstOrFail();

        InventoryService::assertDraft($inventory);

        $this->inventories->removeRoomPhoto($inventory, $photo);

        return response()->noContent();
    }
}
