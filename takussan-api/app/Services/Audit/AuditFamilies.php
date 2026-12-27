<?php

namespace App\Services\Audit;

use App\Services\Privacy\PersonalDataAccessLogger;
use Illuminate\Contracts\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3077 — la FAMILLE d'une ligne du journal (`accounts | money | settings | account_consultation | moderation |
 * radar | platform`), une seule table en code qui sert À LA FOIS la valeur rendue par ligne ({@see self::of()}) et le
 * filtre `filter[family]` de `GET admin/audit` ({@see self::apply()}) : la ligne rendue sous `filter[family]=X` porte
 * `family: X`, toujours.
 *
 * L'ordre de résolution :
 *  1. une action faite EN CONSULTANT le compte d'une personne (`impersonator_id`, ADR-0055 § 5), ou une consultation
 *     de données personnelles (`PersonalDataAccess`) → `account_consultation` ;
 *  2. l'événement, s'il est rangé dans {@see self::EVENTS} ;
 *  3. sinon (événement de modèle — `created`, `updated`… — ou événement inconnu) : le `log_name`, par {@see self::LOG_NAMES} ;
 *  4. sinon `platform`.
 *
 * `AuditFamiliesTest` recense les événements que le code écrit (`->event('…')`, les constantes qu'il passe,
 * `AlertableEvents`) : un événement neuf qui n'est ni rangé ici ni dans {@see self::MODEL_EVENTS} rougit.
 */
final class AuditFamilies
{
    /** @var list<string> */
    public const FAMILIES = ['accounts', 'money', 'settings', 'account_consultation', 'moderation', 'radar', 'platform'];

    /**
     * Les événements de modèle et les mots génériques : leur famille est celle de leur `log_name`.
     *
     * @var list<string>
     */
    public const MODEL_EVENTS = [
        'created', 'updated', 'deleted', 'restored', 'activated', 'revoked', 'expired', 'exported', 'issued',
        'finalized', 'contacted', 'leases', 'matched', 'unmatched', 'ignored',
    ];

    /**
     * La famille de chaque événement nommé. `platform` y figure aussi : un événement rangé « plateforme » l'est
     * délibérément, il n'est pas oublié.
     *
     * @var array<string, list<string>>
     */
    public const EVENTS = [
        'accounts' => [
            'account.deletion.cancelled', 'account.deletion.executed', 'account.deletion.requested',
            'agency.admin_erased', 'agency_admin_removed', 'agency_kind_flipped', 'agency_self_opened',
            'agency_upgrade_approved', 'agency_upgrade_rejected', 'agency_upgrade_requested',
            'agency_upgrade_revoked', 'agent_invited', 'agent_kyc_submitted', 'agent_onboarding_completed',
            'agent_phone_verified', 'agent_reactivated', 'agent_removed', 'agent_suspended', 'data_export_downloaded',
            'data_export_redownloaded', 'data_exported', 'email_released', 'host_individual_onboarded', 'invitation_accepted',
            'invitation_expired', 'invitation_phone_corrected', 'invitation_resent', 'invitation_revoked',
            'invitation_sent', 'invitation_share_link_issued', 'invitation_taken_over', 'invitations_expired_purged', 'share_link_revoked', 'kyc_expired',
            'kept_by_agency', // TCK-3984
            'kyc_rejected', 'kyc_reopened', 'kyc_submitted', 'kyc_verified', 'owner_departed', 'owner_designated', 'owner_invited',
            'owner_kyc_submitted', 'owner_onboarding_completed', 'owner_phone_verified', 'owner_tax_id_set',
            'owner_transfer_refused', // TCK-3986
            'owner_transferred', 'privacy_register_exported', 'privacy_request_due_soon', 'role_assigned',
            'role_capabilities_changed', 'role_created', 'service_provider_invited', 'social_linked', 'social_unlinked', 'sp_collaboration_added',
            'sp_kyc_submitted', 'sp_onboarding_completed', 'sp_phone_verified', 'super_admin_2fa_enrolled',
            'super_admin_2fa_reset', 'super_admin_account_unlocked', 'super_admin_agency_provisioned',
            'super_admin_agency_admin_named', 'super_admin_agency_reinstated', 'super_admin_agency_reopened',
            'super_admin_agency_suspended', 'super_admin_bootstrapped',
            'super_admin_data_export_requested', 'super_admin_invitation_resent', 'super_admin_invitation_revoked',
            'super_admin_invited', 'super_admin_kyc_reminded', 'super_admin_lease_ended', 'super_admin_operator_level_changed',
            'super_admin_operator_revoked', 'super_admin_password_reset_forced', 'super_admin_role_attached',
            'super_admin_role_pending', 'super_admin_sessions_revoked', 'super_admin_upgrade_kyc_reminded',
            'super_admin_user_blocked', 'super_admin_user_erasure_requested', 'super_admin_user_reactivated',
            'team_member_reactivated', 'team_member_suspended', 'two_factor_disabled', 'user_data_export_requested',
        ],
        'money' => [
            'agency_payout_threshold_changed', 'agency_payout_threshold_relax_expired',
            'agency_payout_threshold_relax_requested', 'agency_spotlight_offer_yielded', 'agency_spotlight_purchased',
            'agency_upgrade_subscription_assigned', 'commission.reopened', 'deposit_refund_reversed', 'deposit_refunded',
            'duplicate_refunded', 'invoice_reminder_sent', 'late_fee_applied', 'late_fee_paid',
            'lease_payment_annulled', 'late_fee_annulled', 'invoice_reopened', 'booking_payment_annulled', // P349.01, P349.04 à P349.06
            'lease_exit_penalty_waived', 'lease_payment_link_issued', 'lease_payment_link_revoked', 'lease_payment_written_off', 'open_checkout_overridden', 'payment_ignored',
            'payment_unignored', 'payout_clawback_settled', 'payout_method_unverified',
            'service_provider_bill.recharge_changed', 'service_provider_bill.resubmitted', // TCK-3704, TCK-3706
            'service_provider_bill.rejected', 'service_provider_bill.validated', // TCK-3708
            'super_admin_agency_spotlight_granted', 'super_admin_agency_spotlight_revoked',
            'super_admin_boost_cancelled', 'super_admin_boost_offered', 'super_admin_boost_product_created',
            'super_admin_boost_product_updated', 'super_admin_credits_adjusted', 'super_admin_payout_approved',
            'super_admin_payout_cancelled', 'super_admin_payout_marked_paid', 'super_admin_payout_period_closed',
            'super_admin_plan_created', 'super_admin_plan_deleted', 'super_admin_plan_updated',
            'super_admin_subscription_assigned', 'super_admin_subscription_cancelled',
            'super_admin_subscription_overrides_updated',
        ],
        'settings' => [
            'agency_setting_updated', 'search_alias_settings_updated', 'search_alias_updated', 'super_admin_ai_model_created',
            'super_admin_ai_model_reverted', 'super_admin_ai_model_updated', 'super_admin_ai_role_reset',
            'super_admin_ai_role_updated', 'super_admin_ai_usage_updated', 'super_admin_alert_rule_created',
            'super_admin_alert_rule_deleted', 'super_admin_alert_rule_updated', 'super_admin_announcement_created',
            'super_admin_announcement_resumed', 'super_admin_announcement_stopped',
            'super_admin_announcement_updated', 'super_admin_feature_flag_updated', 'super_admin_integration_tested',
            'super_admin_integration_updated', 'super_admin_maintenance_cancelled',
            'super_admin_maintenance_scheduled', 'super_admin_notification_template_updated',
            'super_admin_setting_updated', 'threshold_alert_updated', 'webhook_token_rotated',
        ],
        'account_consultation' => [
            'personal_data_viewed', 'super_admin_impersonation_started', 'super_admin_impersonation_stopped',
        ],
        'moderation' => [
            'conversation_reports_handled', 'document_verification_reset', 'property.approved',
            'property.archived_bulk', 'property.duplicate_resolved', 'property.duplicated', 'property.rejected',
            'property.report_resolved', 'property.resubmitted', 'property.unpublished_on_account_erasure', 'property.withdrawn', // TCK-3053
            'property.visibility_bulk', 'review.moderated', 'review.published', 'super_admin_moderation_decision',
            'super_admin_tag_created', 'super_admin_tag_disabled', 'super_admin_tag_updated', 'tag.attached',
            'tag.detached',
        ],
        'radar' => [
            'radar_account_released', 'radar_activation_reminder_sent', 'radar_advertiser_revoked',
            'radar_availability_answered', 'radar_claim_declined', 'radar_claim_reminder_sent', // TCK-3063
            'radar_claimed', 'radar_consent_reply_deposited',
            'radar_consent_reply_received', 'radar_consent_reply_settled', // TCK-3191
            'radar_crawl_source_updated', 'radar_demand_refreshed',
            'radar_demand_updated', 'radar_listing_auto_merged', 'radar_listing_photos',
            'radar_listing_source_added', // TCK-3066
            'radar_listing_unmerged',
            'radar_mandate_taken_back', 'radar_orphan_absorbed', 'radar_outreach_outcome', 'radar_published',
            'radar_purged', 'radar_source_listing_gone', 'radar_stop_received', 'radar_target_created',
            'radar_target_retired', 'radar_target_revision_reverted', 'radar_target_updated', 'radar_terms_accepted',
            'radar_whatsapp_delivery_failed', 'radar_withdrawal_proposed',
        ],
        'platform' => [
            'absence.declared', 'absence.updated', 'audit_export_downloaded', 'audit_exported', 'booking_completed',
            'booking_expired', 'booking_not_selected', 'counter_offer_accepted', 'counter_offer_declined',
            'counter_offer_expired', 'counter_offer_proposed', 'document.version.purged', 'document.version.restored',
            'document.version.uploaded', 'document_visibility_changed', 'inventory_pdf_sent', 'inventory_returned_to_draft', 'lead_unhandled',
            'lease_created', 'lease_draft_abandoned', 'lease_early_termination_cancelled',
            'lease_early_termination_confirmed', 'lease_early_termination_requested', 'lease_expired',
            'lease_renewal_schedule_cancelled', 'lease_renewed', 'lease_rent_reviewed', 'lease_schedule_gap',
            'lease_termination_schedule_cancelled', 'maintenance.cancelled_property_deleted', 'maintenance.contested',
            'maintenance.declined', 'maintenance.started', 'ops_critical_job_failed', 'ops_failed_jobs_spike',
            'ops_health_degraded', 'ops_queue_stalled', 'owner_mandate_terms_updated',
            'owner_works_threshold_updated', 'property.owner_restored', 'property.primary_agent_designated',
            'quote.approved', 'quote.awaiting_owner', 'quote.rejected', 'quote.reopened', 'quote.requested', 'quote.submitted',
            'responsible_agent_changed', 'suggested_stage_dismissed', 'super_admin_ai_evaluation_requested',
            'super_admin_ai_evaluation_suite_requested', 'super_admin_alert_acknowledged',
            'super_admin_job_bulk_retried', 'super_admin_job_deleted', 'super_admin_job_retried',
            'super_admin_report_exported', 'super_admin_webhook_replayed', 'tenant_checklist_completed',
            'tenant_checklist_created', 'tenant_checklist_item_completed', 'tenant_checklist_item_reopened',
            'tenant_welcomed', 'visit.confirmed_by_owner', 'visit.report_changed', 'webhook_processing_failed',
        ],
    ];

    /**
     * La famille d'un événement de modèle ou inconnu, par son `log_name`.
     *
     * @var array<string, list<string>>
     */
    public const LOG_NAMES = [
        'accounts' => [
            'User', 'Account', 'Agency', 'Membership', 'KYC', 'KycDossier', 'Invitation', 'Onboarding', 'Security',
            'UserSupport', 'Privacy', 'PrivacyRequest', 'team', 'OwnerProfile', 'AgencyUpgradeRequest', 'AgencyUpgrade',
            'AgencyRole', 'RoleDelegation', 'DataExport',
        ],
        'money' => [
            'Billing', 'LeasePayment', 'LeasePaymentReminder', 'BankStatementLine', 'BankStatement', 'Invoice', 'Credits',
            'Boost', 'AgencySpotlight', 'BookingPayment', 'Payout', 'PayoutMethod', 'PlatformPayout', 'AgencySubscription',
            'Plan', 'CommissionEntry', 'ServiceProviderBill',
        ],
        'settings' => ['Integration', 'Announcement', 'Setting', 'FeatureFlag'],
        'moderation' => ['Review'],
        'radar' => ['Radar'],
    ];

    /** La famille d'une ligne. */
    public static function of(?string $logName, ?string $event, mixed $impersonatorId = null): string
    {
        if ($impersonatorId !== null || $logName === PersonalDataAccessLogger::LOG_NAME) {
            return 'account_consultation';
        }
        if ($event !== null && ($family = self::eventFamilies()[$event] ?? null) !== null) {
            return $family;
        }

        return self::logFamilies()[$logName ?? ''] ?? 'platform';
    }

    /**
     * `filter[family]=<famille>` : la même résolution que {@see self::of()}, en SQL. Une famille inconnue ne rend rien.
     */
    public static function apply(Builder $query, string $family): void
    {
        if (! in_array($family, self::FAMILIES, true)) {
            $query->whereRaw('1 = 0');

            return;
        }
        if ($family === 'account_consultation') {
            $query->where(fn (Builder $q) => $q->whereNotNull('impersonator_id')
                ->orWhere('log_name', PersonalDataAccessLogger::LOG_NAME));

            return;
        }

        $event = DB::raw("coalesce(event, '')");
        $logName = DB::raw("coalesce(log_name, '')");
        $named = array_keys(self::eventFamilies());
        // Une famille « de rang » (hors `platform`) : son événement nommé, ou un événement non nommé de son `log_name`.
        $matches = function (Builder $q, array $events, array $logNames) use ($event, $logName, $named): void {
            $q->whereIn($event, $events === [] ? [''] : $events)
                ->orWhere(fn (Builder $q) => $q->whereNotIn($event, $named)->whereIn($logName, $logNames === [] ? ["\0"] : $logNames));
        };

        $query->whereNull('impersonator_id')->where($logName, '<>', PersonalDataAccessLogger::LOG_NAME);
        if ($family === 'platform') {
            $events = array_merge(...array_values(array_diff_key(self::EVENTS, ['platform' => true])));
            $logNames = array_merge(...array_values(self::LOG_NAMES));
            $query->whereNot(fn (Builder $q) => $matches($q, $events, $logNames));

            return;
        }
        $query->where(fn (Builder $q) => $matches($q, self::EVENTS[$family] ?? [], self::LOG_NAMES[$family] ?? []));
    }

    /** @return array<string, string> */
    private static function eventFamilies(): array
    {
        static $map = null;

        return $map ??= collect(self::EVENTS)->flatMap(fn (array $events, string $family) => array_fill_keys($events, $family))->all();
    }

    /** @return array<string, string> */
    private static function logFamilies(): array
    {
        static $map = null;

        return $map ??= collect(self::LOG_NAMES)->flatMap(fn (array $names, string $family) => array_fill_keys($names, $family))->all();
    }
}
