<?php

namespace App\Http\Resources;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Enums\Capability;
use App\Models\User;
use App\Services\Media\AgencyWatermarkContext;
use App\Services\Messaging\Copilote\ReglagesDuCopilote;
use App\Services\Payout\PayoutApprovalThreshold;
use App\Services\Payout\PayoutApprovers;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;

class AgencyResource extends BaseResource
{
    private bool $fiche = false;

    /** P293.02 (TCK-3451) — la fiche d'UNE agence : elle dit si le seuil manque d'un second approbateur ; une liste, non. */
    public function commeFiche(): static
    {
        $this->fiche = true;

        return $this;
    }

    public function toArray(Request $request): array
    {
        $seesMoneyOut = $this->seesMoneyOut($request);

        return [
            'id' => $this->id,
            'name' => $this->name,
            'slug' => $this->slug,
            'kind' => $this->kind?->value,
            'license_number' => $this->license_number,
            'description' => $this->description,
            'email' => $this->email,
            'phone' => $this->phone,
            'website' => $this->website,
            'commission_rate' => $this->commission_rate !== null ? (float) $this->commission_rate : null,
            // TCK-1182 (P100.03) — `whenHas` : sous un sparse fieldset qui ne lit pas la colonne, la clé
            // est omise au lieu d'une valeur inventée (montant à 0, nature ou devise par défaut).
            'currency' => $this->whenHas('currency', fn () => $this->currency?->value ?? 'XOF'),
            // TCK-594 (ADR-0039 §4, §5) — le seuil des quatre yeux (`null` = désactivé), la TVA par
            // défaut des factures et les mentions légales que le PDF imprime.
            // VERIF-594 m-2 — le seuil ne se lit que par qui prépare ou approuve les reversements de
            // l'agence : le connaître aide à fractionner sous lui. Un étalement et non `when()` :
            // `show` appelle `toArray()` sans `resolve()`, qui laisserait la clé en place.
            ...($seesMoneyOut ? [
                'payout_approval_threshold' => $this->payout_approval_threshold !== null ? (float) $this->payout_approval_threshold : null,
                // VERIF-594 M-2 — un relâchement en attente d'un second détenteur de `payouts.approve`.
                // VERIF-594 passe 2, N-4 — une demande expirée ne se montre plus : elle ne se confirme plus.
                'pending_payout_threshold_change' => $this->pending_payout_threshold_requested_at !== null
                    && ! PayoutApprovalThreshold::isExpired($this->pending_payout_threshold_requested_at) ? [
                        'threshold' => $this->pending_payout_threshold !== null ? (float) $this->pending_payout_threshold : null,
                        'requested_by_id' => $this->pending_payout_threshold_requested_by_id,
                        'requested_at' => $this->iso($this->pending_payout_threshold_requested_at),
                        'expires_at' => $this->iso($this->pending_payout_threshold_requested_at->copy()->addDays(PayoutApprovalThreshold::REQUEST_TTL_DAYS)),
                    ] : null,
                // P293.02 (TCK-3451) — sous un seuil actif, moins de deux personnes peuvent approuver.
                ...($this->fiche ? [
                    'payout_approver_missing' => $this->payout_approval_threshold !== null
                        && app(PayoutApprovers::class)->holders($this->resource)->count() < 2,
                ] : []),
            ] : []),
            'default_tax_rate' => $this->default_tax_rate !== null ? (float) $this->default_tax_rate : null,
            'legal_name' => $this->legal_name,
            'ninea' => $this->ninea,
            'rccm' => $this->rccm,
            'legal_address' => $this->legal_address,
            // TCK-2518 — la vitrine de la fiche publique, relue par l'écran de saisie (TCK-2524).
            'tagline' => $this->whenHas('tagline'),
            'highlights' => $this->whenHas('highlights', fn ($valeur) => $valeur ?? []),
            'showcase_property_ids' => $this->whenHas('showcase_property_ids', fn ($valeur) => $valeur ?? []),
            'median_response_minutes' => $this->whenHas('median_response_minutes'),
            // TCK-2576 — le numéro WhatsApp de l'agence, relu par l'écran de saisie.
            'phone_whatsapp' => $this->whenHas('phone_whatsapp'),
            // TCK-3033 — le profil Google Business, relu par l'écran de saisie.
            'google_business_url' => $this->whenHas('google_business_url'),
            'is_verified' => (bool) $this->is_verified,
            'status' => $this->status?->value,
            'properties_count' => $this->properties_count,
            'active_leases_count' => $this->active_leases_count,
            'average_rating' => $this->average_rating !== null ? (float) $this->average_rating : null,
            'reviews_count' => (int) ($this->reviews_count ?? 0), // TCK-597 — avis publiés seulement
            'logo_url' => $this->getFirstMediaUrl('logo') ?: null,
            // TCK-966 (P47.07) — les clés que l'assistant écrivait sans lecteur ne sortent plus.
            'settings' => $this->settings !== null ? self::withoutOnboardingKeys($this->settings) : null,
            // TCK-269 — metadata carries `welcome.standard_unlocked_at` (read by
            // the agency-standard welcome modale). Exposed verbatim so the
            // frontend hook can detect it without a dedicated endpoint.
            // P47.06 (TCK-960) — `legal_info.*` n'est plus écrit (le flip et l'écran d'agence écrivent
            // les colonnes `legal_name`, `ninea`, `rccm`, `legal_address`, TCK-594) : ce qui en reste
            // date d'avant la migration, et ne fait pas foi.
            // TCK-601 — jamais `legal_info.rib_pro` : la migration l'a retiré et le flip ne le
            // recopie plus ; ceci couvre une donnée qui lui serait antérieure.
            'metadata' => $this->metadata !== null ? Arr::except($this->metadata, 'legal_info.rib_pro') : null,
            'moderation_required' => (bool) ($this->moderation_required ?? false),
            // TCK-1004 (P49.04) — le slug s'édite une fois après la bascule en professionnelle.
            'slug_editable' => $this->resource->slugEditableOnce(),
            // TCK-633 — le filigrane est-il allumé pour la PLATEFORME (`media_watermark`, éteint par
            // défaut) ? La configuration d'agence ne propose « Regénérer les filigranes » que s'il
            // l'est. Un booléen d'état, pas le drapeau : il reste hors de `feature-flags/me`.
            'watermark_available' => AgencyWatermarkContext::globallyEnabled(),
            // TCK-2979 (ADR-0131 § 8) — ce que la plateforme laisse aux deux interrupteurs de l'agence (`copilot_enabled`,
            // `voice_transcription_enabled`) : l'écran les grise et dit pourquoi. Pour qui peut mettre l'agence à jour
            // seulement — un étalement, pas `when()` (cf. VERIF-594 plus haut) —, et les listes ne paient aucune requête.
            ...($this->peutMettreAJour($request) ? ['ai_platform' => self::etatDeLaPlateforme($request)] : []),
            'primary_admin_id' => $this->primary_admin_id,
            'created_at' => $this->iso($this->created_at),
        ];
    }

    /** TCK-2979 — l'état de la plateforme ne dépend pas de l'agence : lu une fois par requête, même pour une liste. */
    private static function etatDeLaPlateforme(Request $request): array
    {
        if (! $request->attributes->has('ai_platform')) {
            $request->attributes->set('ai_platform', app(ReglagesDuCopilote::class)->etatDeLaPlateforme());
        }

        return $request->attributes->get('ai_platform');
    }

    /** TCK-2979 — `AgencyPolicy::update` : l'administrateur de l'agence (ou le super-admin). */
    private function peutMettreAJour(Request $request): bool
    {
        $user = $request->user();

        return $user instanceof User && $user->can('update', $this->resource);
    }

    /** VERIF-594 m-2 — détenteur de `payouts.approve` ou de `payouts.create` DANS cette agence, dont il est personnel (TCK-3709). */
    private function seesMoneyOut(Request $request): bool
    {
        $user = $request->user();

        return $user instanceof User
            && ($user->canActAt(Capability::PayoutsApprove, $this->resource) || $user->canActAt(Capability::PayoutsCreate, $this->resource))
            && ($user->agitEnConsole() || $user->staffAgencyId() === (int) $this->resource->id);
    }

    /**
     * TCK-966 (P47.07) — `primary_city`, `primary_property_type`, `onboarding_source` et
     * `payment.preferred_provider` n'ont aucun lecteur ; une agence créée avant ce ticket peut encore
     * les porter. Un `payment` vidé par ce retrait ne sort pas en `[]`.
     *
     * @param  array<string, mixed>  $settings
     * @return array<string, mixed>
     */
    private static function withoutOnboardingKeys(array $settings): array
    {
        $settings = Arr::except($settings, ['primary_city', 'primary_property_type', 'onboarding_source', 'payment.preferred_provider']);

        if (($settings['payment'] ?? null) === []) {
            unset($settings['payment']);
        }

        return $settings;
    }
}
