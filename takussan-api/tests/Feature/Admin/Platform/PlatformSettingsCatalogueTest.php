<?php

namespace Tests\Feature\Admin\Platform;

use App\Domain\Settings\EditablePlatformSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * TCK-600 — AC15 : la console n'édite que des clés qu'un code lit, et l'API ne sert plus de
 * libellé (le front traduit par clé). TCK-651 (ADR-0065) y ajoute les cinq réglages métier.
 */
class PlatformSettingsCatalogueTest extends TestCase
{
    use RefreshDatabase;

    public function test_le_catalogue_se_reduit_aux_cles_lues(): void
    {
        $this->assertSame(
            [
                'currency.default', 'currency.supported', 'platform.session_max_minutes',
                'credits.welcome_amount', 'credits.welcome_validity_days', 'credits.expiry_notice_days',
                'boost.bump_cooldown_hours', 'boost.sponsored_slots_per_page', 'boost.reserved_top_results',
                // TCK-2525 (amendement du 2026-11-16 d'ADR-0061) — la mise en avant d'agence vendue.
                'spotlight.sale_enabled', 'spotlight.price_credits', 'spotlight.duration_days',
                'spotlight.max_advance_days', 'spotlight.when_taken', 'spotlight.refund_on_suspension',
                'spotlight.offered_overlap', 'spotlight.sell_directory_wide',
                // TCK-651 (ADR-0065) — les réglages métier à repli par agence.
                'invoice.reminder_offsets_days', 'lease.rent_review_max_pct',
                'lease.early_termination_penalty_months', 'lease.require_signature',
                'late_fees.cap_percent',
                // TCK-2643 — la pénalité de retard qu'un bail neuf reprend, après le plafond.
                'lease.late_fee_percent', 'lease.late_fee_grace_days',
                // TCK-2394 (ADR-0079) — l'espace des mandats du Radar.
                'radar.mandate_agency_id',
                // TCK-2588 (ADR-0103 § 4) — le seuil de la relance sans contact.
                'crm.follow_up_days',
                // TCK-2979 (ADR-0131 § 8) — le plafond IA du jour par agence.
                'ai.daily_budget_per_agency_usd',
                'support.phone', 'support.email', // TCK-3617
            ],
            array_keys(EditablePlatformSettings::all()),
        );
    }

    /**
     * P98.10 (TCK-1176) — `platform.session_max_minutes` est lu à chaque émission de jeton (derrière
     * le cache du catalogue) : il ne demande aucun redémarrage, et l'écran ne doit pas le dire.
     */
    public function test_la_duree_de_session_ne_demande_pas_de_redemarrage(): void
    {
        $this->assertFalse((bool) (EditablePlatformSettings::get('platform.session_max_minutes')['requires_restart'] ?? false));
    }

    public function test_la_console_sert_les_cles_sans_libelle_ni_description(): void
    {
        $this->actingAsRole('super_admin');

        $groupes = $this->getJson('/api/admin/settings')->assertOk()->json('data');
        $entrees = collect($groupes)->flatten(1);

        $this->assertEqualsCanonicalizing(
            [
                'currency.default', 'currency.supported', 'platform.session_max_minutes',
                'credits.welcome_amount', 'credits.welcome_validity_days', 'credits.expiry_notice_days',
                'boost.bump_cooldown_hours', 'boost.sponsored_slots_per_page', 'boost.reserved_top_results',
                // TCK-2525 (amendement du 2026-11-16 d'ADR-0061) — la mise en avant d'agence vendue.
                'spotlight.sale_enabled', 'spotlight.price_credits', 'spotlight.duration_days',
                'spotlight.max_advance_days', 'spotlight.when_taken', 'spotlight.refund_on_suspension',
                'spotlight.offered_overlap', 'spotlight.sell_directory_wide',
                // TCK-651 (ADR-0065) — les réglages métier à repli par agence.
                'invoice.reminder_offsets_days', 'lease.rent_review_max_pct',
                'lease.early_termination_penalty_months', 'lease.require_signature',
                'late_fees.cap_percent',
                // TCK-2643 — la pénalité de retard qu'un bail neuf reprend, après le plafond.
                'lease.late_fee_percent', 'lease.late_fee_grace_days',
                // TCK-2394 (ADR-0079) — l'espace des mandats du Radar.
                'radar.mandate_agency_id',
                // TCK-2588 (ADR-0103 § 4) — le seuil de la relance sans contact.
                'crm.follow_up_days',
                // TCK-2979 (ADR-0131 § 8) — le plafond IA du jour par agence.
                'ai.daily_budget_per_agency_usd',
                'support.phone', 'support.email', // TCK-3617
            ],
            $entrees->pluck('key')->all(),
        );
        foreach ($entrees as $entree) {
            $this->assertArrayNotHasKey('label', $entree);
            $this->assertArrayNotHasKey('description', $entree);
        }
    }
}
