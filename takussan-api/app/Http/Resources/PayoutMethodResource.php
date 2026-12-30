<?php

namespace App\Http\Resources;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Agency;
use App\Models\PayoutMethod;
use App\Models\PayoutMethodVerification;
use App\Services\Media\PrivateMediaAccess;
use App\Services\Payout\AgencesPayeuses;
use App\Support\ImpersonationContext;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\Request;

/**
 * TCK-594 (ADR-0039 §6) — la forme masquée pour tous ; la forme claire au TITULAIRE seul.
 *
 * `verified` dit si la destination peut servir AU LECTEUR (VERIF-594 M-6) : pour le personnel d'une
 * agence, vérifiée par son agence, et rien n'y dit l'état chez une autre. Le titulaire lit l'état de CHAQUE
 * agence qui le paie (`agency_verifications`, sans l'auteur ; P335.02, ADR-0039 amendé le 2026-12-26), et
 * `verified` ne lui est vrai que si toutes ont vérifié. Si aucune ne le paie, une vérification quelconque suffit.
 *
 * TCK-714 (P03.04) — sous impersonation, le « titulaire » est l'opérateur qui agit pour lui :
 * `account_identifier` sort alors masqué (quatre derniers caractères), jamais en clair.
 */
class PayoutMethodResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        $holder = $request->user()?->id === $this->user_id;
        $agencyId = $holder ? null : $request->user()?->staffAgencyId();
        $agencies = $holder ? $this->payingAgencies($request) : null;
        $verification = $agencies !== null
            ? $this->verificationForHolder($agencies)
            : ($agencyId !== null ? $this->resource->verificationFor((int) $agencyId) : null);

        return [
            'id' => $this->id,
            'user_id' => $this->user_id,
            'kind' => $this->kind?->value,
            'masked_identifier' => $this->masked_identifier,
            'account_identifier' => $this->when($holder, fn () => app(ImpersonationContext::class)->active()
                ? PayoutMethod::mask((string) $this->account_identifier)
                : $this->account_identifier),
            'account_holder_name' => $this->when($holder, fn () => $this->account_holder_name),
            'is_default' => (bool) $this->is_default,
            'verified' => $verification !== null,
            'verified_at' => $this->iso($verification?->verified_at),
            // P293.07 (TCK-3583) — qui a vérifié, au personnel de l'agence ; la clé manque au titulaire.
            'verified_by' => $this->when(! $holder, fn () => $verification?->verifierForStaff()),
            // P335.02 — au titulaire seul ; la clé manque au personnel d'une agence.
            'agency_verifications' => $this->when($agencies !== null, fn () => $agencies->map(fn (Agency $agency): array => [
                'agency' => ['id' => $agency->id, 'name' => $agency->name],
                'status' => $this->resource->isVerifiedFor((int) $agency->id) ? 'verified' : 'pending',
            ])->values()->all()),
            // TCK-2863 — `verified`, `in_review` (RIB envoyé, pas encore vérifié) ou `to_confirm`.
            // « En revue » est informatif : seul `verified` permet de verser.
            'verification_status' => match (true) {
                $verification !== null => 'verified',
                $this->bank_statement_submitted_at !== null => 'in_review',
                default => 'to_confirm',
            },
            'bank_statement_submitted_at' => $this->iso($this->bank_statement_submitted_at),
            // TCK-2863 — le média du RIB : le titulaire, et le personnel de l'agence qui le paie
            // (celui qui vérifie, `MediaPolicy::sign`).
            'bank_statement_media_id' => $this->resource->getFirstMedia(PayoutMethod::BANK_STATEMENT_COLLECTION)?->id,
            'bank_statement_url' => $this->bankStatementUrl($request),
            'created_at' => $this->iso($this->created_at),
        ];
    }

    /**
     * P335.02 — la vérification la plus récente quand toutes les agences qui paient ont vérifié, sinon `null`.
     *
     * @param  Collection<int, Agency>  $agencies
     */
    private function verificationForHolder(Collection $agencies): ?PayoutMethodVerification
    {
        $verifications = $this->resource->loadMissing('verifications')->verifications;
        if ($agencies->isNotEmpty()) {
            $verifications = $verifications->whereIn('agency_id', $agencies->modelKeys());
            if ($verifications->count() < $agencies->count()) {
                return null;
            }
        }

        return $verifications->sortByDesc('verified_at')->first();
    }

    /** @return Collection<int, Agency> lues une fois par requête : toutes les lignes ont le même titulaire */
    private function payingAgencies(Request $request): Collection
    {
        $key = 'payout_method.paying_agencies.'.$this->user_id;
        if (! $request->attributes->has($key)) {
            $request->attributes->set($key, AgencesPayeuses::de($request->user()));
        }

        return $request->attributes->get($key);
    }

    /**
     * TCK-2463 — l'URL d'API signée du RIB (`PrivateMediaAccess::signedUrl()`, route
     * `media.private.show`), pour qui peut le lire, sinon `null`. Elle remplace
     * `GET /api/media/{id}/sign`, qui signait pour un CDN jamais provisionné : la route rendait un
     * chemin relatif que rien ne servait. Jamais sous impersonation : le RIB porte le numéro en
     * clair, que `account_identifier` masque déjà pour l'opérateur (TCK-714).
     */
    private function bankStatementUrl(Request $request): ?string
    {
        $media = $this->resource->getFirstMedia(PayoutMethod::BANK_STATEMENT_COLLECTION);
        if ($media === null || app(ImpersonationContext::class)->active()
            || $request->user()?->can('sign', $media) !== true) {
            return null;
        }

        return app(PrivateMediaAccess::class)->signedUrl($media);
    }
}
