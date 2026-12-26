<?php

namespace Tests\Feature\Audit;

use App\Services\Audit\AuditFamilies;
use Tests\TestCase;

/**
 * TCK-4028 (P348.06) — la garde : tout événement d'`AuditFamilies::EVENTS` a son nom dans le journal de l'agence
 * (`admin.audit.events`, fr et en), ou figure ici. Sans nom, une ligne s'y lit « Autre action ».
 *
 * La liste est celle des événements sans nom au 2026-12-26, tels quels : presque tous de la console ou du radar, que
 * l'agence ne reçoit pas. Un événement neuf que l'agence lit se nomme ; il n'entre ici que si elle ne le lit jamais.
 */
class LibellesDuJournalDAgenceTest extends TestCase
{
    /** @var list<string> */
    private const SANS_NOM = [
        'super_admin_2fa_enrolled', 'super_admin_2fa_reset', 'super_admin_account_unlocked',
        'super_admin_agency_provisioned', 'super_admin_agency_reinstated', 'super_admin_agency_suspended',
        'super_admin_bootstrapped', 'super_admin_data_export_requested', 'super_admin_invitation_resent',
        'super_admin_invitation_revoked', 'super_admin_invited', 'super_admin_operator_level_changed',
        'super_admin_operator_revoked', 'super_admin_password_reset_forced', 'super_admin_role_attached',
        'super_admin_role_pending', 'super_admin_sessions_revoked', 'super_admin_user_blocked',
        'super_admin_user_erasure_requested', 'super_admin_user_reactivated',
        'super_admin_agency_spotlight_granted', 'super_admin_agency_spotlight_revoked',
        'super_admin_boost_cancelled', 'super_admin_boost_offered', 'super_admin_boost_product_created',
        'super_admin_boost_product_updated', 'super_admin_payout_approved', 'super_admin_payout_cancelled',
        'super_admin_payout_marked_paid', 'super_admin_payout_period_closed', 'super_admin_plan_created',
        'super_admin_plan_deleted', 'super_admin_plan_updated', 'search_alias_settings_updated',
        'search_alias_updated', 'super_admin_ai_model_created', 'super_admin_ai_model_reverted',
        'super_admin_ai_model_updated', 'super_admin_ai_role_reset', 'super_admin_ai_role_updated',
        'super_admin_ai_usage_updated', 'super_admin_alert_rule_created', 'super_admin_alert_rule_deleted',
        'super_admin_alert_rule_updated', 'super_admin_announcement_created', 'super_admin_announcement_resumed',
        'super_admin_announcement_stopped', 'super_admin_announcement_updated', 'super_admin_feature_flag_updated',
        'super_admin_integration_tested', 'super_admin_integration_updated', 'super_admin_maintenance_cancelled',
        'super_admin_maintenance_scheduled', 'super_admin_notification_template_updated',
        'super_admin_setting_updated', 'threshold_alert_updated', 'super_admin_impersonation_started',
        'super_admin_impersonation_stopped', 'super_admin_moderation_decision', 'super_admin_tag_created',
        'super_admin_tag_disabled', 'super_admin_tag_updated', 'radar_account_released',
        'radar_activation_reminder_sent', 'radar_advertiser_revoked', 'radar_availability_answered',
        'radar_claim_declined', 'radar_claim_reminder_sent', 'radar_claimed', 'radar_consent_reply_deposited',
        'radar_consent_reply_received', 'radar_consent_reply_settled', 'radar_crawl_source_updated',
        'radar_demand_refreshed', 'radar_demand_updated', 'radar_listing_auto_merged', 'radar_listing_photos',
        'radar_listing_source_added', 'radar_listing_unmerged', 'radar_mandate_taken_back', 'radar_orphan_absorbed',
        'radar_outreach_outcome', 'radar_published', 'radar_purged', 'radar_source_listing_gone',
        'radar_stop_received', 'radar_target_created', 'radar_target_retired', 'radar_target_revision_reverted',
        'radar_target_updated', 'radar_terms_accepted', 'radar_whatsapp_delivery_failed',
        'radar_withdrawal_proposed', 'ops_critical_job_failed', 'ops_failed_jobs_spike', 'ops_health_degraded',
        'ops_queue_stalled', 'super_admin_ai_evaluation_requested', 'super_admin_ai_evaluation_suite_requested',
        'super_admin_alert_acknowledged', 'super_admin_job_bulk_retried', 'super_admin_job_deleted',
        'super_admin_job_retried', 'super_admin_report_exported', 'super_admin_webhook_replayed',
    ];

    public function test_chaque_evenement_a_son_nom_au_journal_de_l_agence(): void
    {
        $evenements = array_merge(...array_values(AuditFamilies::EVENTS));
        $this->assertGreaterThan(200, count($evenements));

        foreach (['fr', 'en'] as $langue) {
            $messages = json_decode((string) file_get_contents(base_path("../takussan-web/src/messages/{$langue}.json")), true, flags: JSON_THROW_ON_ERROR);
            $noms = $messages['admin']['audit']['events'];
            $sansNom = array_values(array_filter($evenements, fn (string $e): bool => ! isset($noms[str_replace('.', '_', $e)])));

            $this->assertSame([], array_values(array_diff($sansNom, self::SANS_NOM)), "sans nom au journal de l'agence ({$langue})");
            $this->assertSame([], array_values(array_diff(self::SANS_NOM, $sansNom)), "exceptions périmées ({$langue})");
        }
    }
}
