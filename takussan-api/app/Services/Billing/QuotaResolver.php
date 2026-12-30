<?php

namespace App\Services\Billing;

use App\Models\Agency;
use App\Models\AgencySubscription;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\Currency;
use App\Models\Enums\InvitationStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Invitation;
use App\Models\Profiles\AgentProfile;
use App\Models\Property;

class QuotaResolver
{
    public function currentSubscription(Agency|int|null $agency): ?AgencySubscription
    {
        $agencyId = $agency instanceof Agency ? $agency->id : $agency;
        if (! $agencyId) {
            return null;
        }

        return AgencySubscription::query()
            ->with('plan')
            ->where('agency_id', $agencyId)
            ->whereNull('ended_at')
            // Deterministic pick if more than one open subscription exists —
            // the freshest period wins so commission %/limits are stable.
            ->orderByDesc('current_period_start')
            ->orderByDesc('id')
            ->first();
    }

    public function effectivePlatformFeePct(AgencySubscription $subscription): float
    {
        return (float) ($subscription->platform_fee_pct_override ?? $subscription->plan?->platform_fee_pct ?? 0);
    }

    /**
     * Returns the effective platform fee % for an agency at "now" — resolves
     * the active subscription and applies any override. Used by TCK-223 to
     * freeze the fee at payment time on booking_payments / lease_payments.
     * Returns 0.0 when the agency has no active subscription (conservative
     * default — no commission charged for un-subscribed agencies).
     */
    public function effectivePlatformFeePctForAgency(Agency|int|null $agency): float
    {
        $subscription = $this->currentSubscription($agency);

        return $subscription ? $this->effectivePlatformFeePct($subscription) : 0.0;
    }

    /** TCK-4098 — le plafond de la commission par paiement, en FCFA : la dérogation, à défaut le plan ; `null`, sans plafond. */
    public function effectivePlatformFeeCap(AgencySubscription $subscription): ?float
    {
        $cap = $subscription->platform_fee_cap_xof_override ?? $subscription->plan?->platform_fee_cap_xof;

        return $cap === null ? null : (float) $cap;
    }

    /**
     * TCK-4098 — le taux et le plafond à figer sur un paiement de cette devise. Le plafond est en FCFA de l'Afrique de
     * l'Ouest : aucune conversion n'existe, un paiement d'une autre devise n'en porte pas.
     *
     * @return array{pct: float, cap: float|null}
     */
    public function platformFeeTermsForAgency(int $agencyId, Currency|string|null $currency): array
    {
        $subscription = $this->currentSubscription($agencyId);
        $code = $currency instanceof Currency ? $currency->value : ($currency ?? Currency::default()->value);

        return [
            'pct' => $subscription ? $this->effectivePlatformFeePct($subscription) : 0.0,
            'cap' => $subscription && $code === Currency::XOF->value ? $this->effectivePlatformFeeCap($subscription) : null,
        ];
    }

    public function effectiveLimits(AgencySubscription $subscription): array
    {
        $planLimits = $subscription->plan?->limits ?? [];
        $overrides = $subscription->limits_override ?? [];

        return array_replace($planLimits, $overrides);
    }

    public function effectiveLimitsForAgency(Agency|int|null $agency): array
    {
        $subscription = $this->currentSubscription($agency);

        return $subscription ? $this->effectiveLimits($subscription) : [];
    }

    /** Les statuts qu'une annonce occupe dans le quota : en ligne, ou en passe de l'être. */
    public const ACTIVE_LISTING_STATUSES = [
        PropertyStatus::Available,
        PropertyStatus::Published,
        PropertyStatus::Pending,
        PropertyStatus::PendingReview,
    ];

    /**
     * TCK-627 — l'usage du quota d'annonces, pour le DIRE avant l'assistant : la limite ne se
     * voyait qu'au refus de l'envoi, après six étapes. `limit` nul = illimité (pas d'abonnement,
     * ou pas de borne).
     *
     * @return array{limit: ?int, used: int, can_create: bool}
     */
    public function listingUsage(Agency|int|null $agency): array
    {
        $subscription = $this->currentSubscription($agency);
        $limit = $subscription ? ($this->effectiveLimits($subscription)['max_active_listings'] ?? null) : null;
        $agencyId = $agency instanceof Agency ? $agency->id : $agency;

        $used = $agencyId
            ? Property::query()->where('agency_id', $agencyId)->whereIn('status', self::ACTIVE_LISTING_STATUSES)->count()
            : 0;

        return [
            'limit' => $limit === null ? null : (int) $limit,
            'used' => $used,
            'can_create' => $limit === null || $used < (int) $limit,
        ];
    }

    /**
     * TCK-3295 — les annonces que l'espace peut encore recevoir, pour le DIRE avant un geste qui en crée plusieurs ; `null` :
     * rien ne le borne. Le même compte que {@see self::assertCanCreateActiveListing()}, qui les refuse une à une.
     */
    public function remainingListings(Agency|int $agency): ?int
    {
        ['limit' => $limit, 'used' => $used] = $this->listingUsage($agency);

        return $limit === null ? null : max(0, $limit - $used);
    }

    public function assertCanCreateActiveListing(Agency|int|null $agency): void
    {
        if (! $this->listingUsage($agency)['can_create']) {
            abort_code(422, 'quota.listings_exceeded');
        }
    }

    /**
     * TCK-2669 (AC6) — l'usage du quota d'agents, dit à côté de celui des biens. Un agent compte
     * quand son profil est ACTIF : un brouillon (invitation en attente), un profil désactivé ou
     * suspendu n'occupe pas de place. {@see self::assertCanAddAgent()} lit le même compte — une seule
     * définition, pour que l'affiché et le contrôlé ne divergent pas.
     *
     * @return array{limit: ?int, used: int}
     */
    public function agentUsage(Agency|int|null $agency): array
    {
        $subscription = $this->currentSubscription($agency);
        $limit = $subscription ? ($this->effectiveLimits($subscription)['max_agents'] ?? null) : null;
        $agencyId = $agency instanceof Agency ? $agency->id : $agency;

        $used = $agencyId
            ? AgentProfile::query()->where('agency_id', $agencyId)->where('status', AgentProfileStatus::Active)->count()
            : 0;

        return ['limit' => $limit === null ? null : (int) $limit, 'used' => $used];
    }

    /**
     * P382.01 (TCK-4082) — un agent de plus prend une place : acceptation d'une invitation, réactivation, rôle d'agent
     * donné. Refuse l'AJOUT, jamais ce qui existe : une agence déjà au-delà de son offre garde tous ses agents. À appeler
     * dans la transaction qui ajoute : la ligne de l'agence est verrouillée, deux ajouts simultanés se comptent l'un l'autre.
     */
    public function assertCanAddAgent(Agency|int $agency, bool $parLInvite = false): void
    {
        if ($this->agentUsage($agency)['limit'] === null) {
            return;
        }
        Agency::query()->whereKey($agency instanceof Agency ? $agency->id : $agency)->lock('for no key update')->first(['id']);
        ['limit' => $limit, 'used' => $used] = $this->agentUsage($agency);

        if ($limit !== null && $used >= $limit) {
            // L'invité n'y peut rien : 409, et une phrase qui le renvoie vers l'agence.
            $parLInvite ? abort_code(409, 'invitation.agency_team_full') : abort_code(422, 'quota.agents_exceeded');
        }
    }

    /**
     * P382.01 (TCK-4082) — inviter un agent : les invitations encore ouvertes comptent aussi, pour qu'aucun invité ne
     * trouve l'équipe complète en ouvrant son lien. `agentUsage()` ne les compte pas : elles n'occupent pas de place.
     */
    public function assertCanInviteAgent(Agency|int $agency): void
    {
        $this->assertCanAddAgent($agency);
        ['limit' => $limit, 'used' => $used] = $this->agentUsage($agency);
        if ($limit === null) {
            return;
        }

        $ouvertes = Invitation::query()
            ->where('agency_id', $agency instanceof Agency ? $agency->id : $agency)
            ->where('invitable_type', (new AgentProfile)->getMorphClass())
            ->where('status', InvitationStatus::Sent)
            ->where('expires_at', '>', now())
            ->count();
        abort_code_if($used + $ouvertes >= $limit, 422, 'quota.agents_and_invitations_exceeded');
    }
}
