<?php

namespace App\Support\Jobs;

use App\Jobs\Accounting\MatchBankStatementJob;
use App\Jobs\Accounting\MatchBankStatementLinesJob;
use App\Jobs\Accounting\ParseBankStatementJob;
use App\Jobs\Accounting\RematchAfterManualSettlementJob;
use App\Jobs\Ai\RunAiEvaluation;
use App\Jobs\Audit\ExportActivityLogJob;
use App\Jobs\Audit\PurgeExpiredActivityLogExports;
use App\Jobs\Billing\ProcessTrialExpirations;
use App\Jobs\Billing\RenewAgencySubscriptionPeriods;
use App\Jobs\Booking\CompleteEndedBookingsJob;
use App\Jobs\Booking\ExpirePendingBookingsJob;
use App\Jobs\Copilote\DemanderAuCopilote;
use App\Jobs\Copilote\TranscrireLaNoteVocale;
use App\Jobs\Crm\SendProspectMatchDigest;
use App\Jobs\Documents\BatirLArchiveDuCoffreJob;
use App\Jobs\Documents\PurgerLesArchivesDuCoffre;
use App\Jobs\EmettreLesLiensALaJonction;
use App\Jobs\EmettreLesLiensDAction;
use App\Jobs\EscalateUrgentMaintenanceJob;
use App\Jobs\ExpireBookings;
use App\Jobs\GenerateLeasePaymentSchedule;
use App\Jobs\Inventory\SendSignedInventoryPdf;
use App\Jobs\Invoice\SendOverdueRemindersJob;
use App\Jobs\Lease\ApplyLateFeesJob;
use App\Jobs\Lease\ConfirmEarlyTerminationsJob;
use App\Jobs\Lease\ExpireEndedLeasesJob;
use App\Jobs\Lease\ExtendOpenEndedSchedulesJob;
use App\Jobs\Media\ApplyWatermarkJob;
use App\Jobs\Media\ComputePhotoFingerprintJob;
use App\Jobs\Media\ConvertPhotoConversionsToWebpJob;
use App\Jobs\Media\RegenerateAgencyWatermarksJob;
use App\Jobs\Media\RegeneratePhotoConversionsJob;
use App\Jobs\Notifications\BuildUserDigestJob;
use App\Jobs\Notifications\PrevenirLesTiersDeLaSuspension;
use App\Jobs\Notifications\SendNotificationDigestJob;
use App\Jobs\NotifyNewMessageJob;
use App\Jobs\Permissions\ProcessRoleDelegationsJob;
use App\Jobs\Places\NotifierLaPageDuLieu;
use App\Jobs\Privacy\ProcessDataExport;
use App\Jobs\Privacy\PurgeExpiredDataExports;
use App\Jobs\Property\RevalidatePublicPropertyPage;
use App\Jobs\Radar\CrawlRadarSource;
use App\Jobs\Radar\EmbedRadarListings;
use App\Jobs\Radar\ExtractRadarListing;
use App\Jobs\Radar\FingerprintRadarSourcePhotos;
use App\Jobs\Radar\PrepareRadarListingPhotos;
use App\Jobs\Radar\PublishClaimedRadarListings;
use App\Jobs\Radar\PurgeRadarAdvertiser;
use App\Jobs\Radar\RefreshRadarDemandTargets;
use App\Jobs\Radar\RefreshRadarListing;
use App\Jobs\Radar\TransmitTakenBackConversations;
use App\Jobs\Radar\VerifyRadarConsentReply;
use App\Jobs\RecordPublicSearchAlert;
use App\Jobs\RecordQueueHeartbeat;
use App\Jobs\RefreshDirectoryResponseTimes;
use App\Jobs\RefreshNewBuildSearchLabel;
use App\Jobs\RelayerMessageAuPont;
use App\Jobs\Reporting\GenerateReportExport;
use App\Jobs\Reporting\PurgeExpiredReportExports;
use App\Jobs\Reporting\SnapshotPlatformMetricsJob;
use App\Jobs\Search\RefreshSearchAliases;
use App\Jobs\Search\SyncAgencyPropertiesSearchIndex;
use App\Jobs\SendAdminAlert;
use App\Jobs\SendDeferredSmsJob;
use App\Jobs\SendFavoriteChangeAlerts;
use App\Jobs\SendLeasePaymentReminders;
use App\Jobs\SendPropertyVisitReminders;
use App\Jobs\SendSavedSearchAlerts;
use App\Jobs\SendSmsAfterLateWhatsappFailureJob;
use App\Jobs\SendTaskDueReminders;
use App\Jobs\SyncPropertyCalendarFeedJob;
use App\Jobs\SyncPropertyCalendarFeedsJob;
use App\Jobs\UpdateWhatsappDeliveryStatusJob;
use App\Listeners\Accounting\NotifyStatementFinalized;
use App\Listeners\Accounting\NotifyStatementImported;
use App\Listeners\Lease\CreateTenantOnboardingChecklist;
use App\Listeners\Lease\GenerateCommissionEntries;
use App\Listeners\Lease\NotifyOnEarlyTermination;
use App\Listeners\Lease\NotifyTenantOfDepositRefund;
use App\Listeners\Lease\NotifyTenantOfLateFee;
use App\Listeners\Lease\NotifyTenantOfRenewal;
use App\Listeners\Lease\NotifyTenantOfRentReview;
use App\Listeners\Lease\SendTenantWelcomeNotification;
use App\Listeners\Maintenance\NotifyMaintenanceParticipants;
use App\Mail\NotificationDigestMail;
use App\Notifications\AccountDeletionReminderNotification;
use App\Notifications\AccountDeletionRequestedNotification;
use App\Notifications\AccountDeletionStepUpCodeNotification;
use App\Notifications\ActivityLogExportReadyNotification;
use App\Notifications\AgencyAdminActivationNotification;
use App\Notifications\AgencyUpgradeApprovedNotification;
use App\Notifications\AgencyUpgradeKycReminderNotification;
use App\Notifications\AgencyUpgradeRejectedNotification;
use App\Notifications\AgencyUpgradeRequestSubmittedNotification;
use App\Notifications\AgentTenantInventoryReminderNotification;
use App\Notifications\BookingExpiredNotification;
use App\Notifications\CodedNotification;
use App\Notifications\InvitationAcceptedNotification;
use App\Notifications\InvoiceOverdueReminderNotification;
use App\Notifications\LeaseDepositRefundNotification;
use App\Notifications\LeaseEarlyTerminationNotification;
use App\Notifications\LeasePaymentLateFeeNotification;
use App\Notifications\LeaseRenewedNotification;
use App\Notifications\LeaseRentReviewedNotification;
use App\Notifications\LinkedAccountCodeNotification;
use App\Notifications\PropertyApprovedNotification;
use App\Notifications\PropertyProposedNotification;
use App\Notifications\PropertyRejectedNotification;
use App\Notifications\RegistrationConfirmationNotification;
use App\Notifications\ResetPasswordNotification;
use App\Notifications\SuperAdminAcceptedBroadcast;
use App\Notifications\SuperAdminInvitedBroadcast;
use App\Notifications\TaskDueReminderNotification;
use App\Notifications\TenantInventoryReminderNotification;
use App\Notifications\TenantWelcomeNotification;
use App\Notifications\UrgentMaintenanceCreatedNotification;

/**
 * TCK-3071 (audit 13, décision 3a) — le catalogue des tâches : pour chaque classe mise en file (`ShouldQueue` sous
 * `app/` : tâches, notifications, écouteurs, e-mails — tous peuvent finir dans `failed_jobs`) et chaque tâche
 * planifiée (`routes/console.php`, nommée comme `ScheduledRunRecorder::nomDe()` la journalise), son nom lisible
 * (`key`, traduit côté front), son domaine, et la sûreté de son rejeu.
 *
 * `replay` :
 *  - `safe`   — idempotente : la rejouer ne fait rien de plus que ce qui reste dû ;
 *  - `unsafe` — s'applique une fois : argent, envoi à une personne. **Dans le doute, `unsafe`** (tranché à la
 *    rédaction du ticket) : un rejeu refusé se force d'un clic, un SMS ou des frais doublés ne se reprennent pas.
 *
 * Une classe ABSENTE (celle d'un paquet, par exemple) rend `replay: unknown`, qui se traite comme `unsafe` : rejeu
 * unitaire avec `force` seulement, jamais emportée par `retry-all`. `CatalogueDesTachesTest` rougit sur toute classe
 * `ShouldQueue` de `app/` ou tout événement planifié sans entrée.
 */
final class CatalogueDesTaches
{
    public const SAFE = 'safe';

    public const UNSAFE = 'unsafe';

    public const UNKNOWN = 'unknown';

    /** Les domaines, dans l'ordre où l'écran les regroupe. */
    public const DOMAINES = ['leases', 'billing', 'bookings', 'radar', 'compliance', 'notifications', 'messaging', 'search', 'system'];

    /**
     * Classe ou commande planifiée => [key, domain, replay]. Le motif de chaque `replay` est en commentaire.
     *
     * @var array<string, array{0: string, 1: string, 2: string}>
     */
    private const TACHES = [
        // ─── Baux ────────────────────────────────────────────────────────────────────────────────────────────────
        // Argent : des frais de retard. Gardée par une idempotence de service, mais un double frais se paie : unsafe.
        ApplyLateFeesJob::class => ['lease_late_fees', 'leases', self::UNSAFE],
        // Ne relit que les résiliations dont la pénalité est réglée et non encore confirmées.
        ConfirmEarlyTerminationsJob::class => ['lease_early_terminations', 'leases', self::SAFE],
        // Ne relit que des baux `active` échus.
        ExpireEndedLeasesJob::class => ['lease_expirations', 'leases', self::SAFE],
        // Crée des loyers : reprend au dernier mois couvert, mais un doublon se lirait comme un loyer dû de plus.
        ExtendOpenEndedSchedulesJob::class => ['lease_schedule_extensions', 'leases', self::UNSAFE],
        // Crée des échéances d'argent : un doublon se lirait comme un loyer dû de plus.
        GenerateLeasePaymentSchedule::class => ['lease_payment_schedule', 'leases', self::UNSAFE],
        // Envoi : un rappel de loyer à un locataire.
        SendLeasePaymentReminders::class => ['lease_payment_reminders', 'leases', self::UNSAFE],
        // Argent : des écritures de commission (idempotence du service, mais l'argent penche vers unsafe).
        GenerateCommissionEntries::class => ['lease_commission_entries', 'leases', self::UNSAFE],
        // `firstOrCreate` sur le bail : une seconde passe ne crée rien.
        CreateTenantOnboardingChecklist::class => ['tenant_onboarding_checklist', 'leases', self::SAFE],
        // Envois au locataire.
        NotifyOnEarlyTermination::class => ['lease_early_termination_notice', 'leases', self::UNSAFE],
        NotifyTenantOfDepositRefund::class => ['lease_deposit_refund_notice', 'leases', self::UNSAFE],
        NotifyTenantOfLateFee::class => ['lease_late_fee_notice', 'leases', self::UNSAFE],
        NotifyTenantOfRenewal::class => ['lease_renewal_notice', 'leases', self::UNSAFE],
        NotifyTenantOfRentReview::class => ['lease_rent_review_notice', 'leases', self::UNSAFE],
        SendTenantWelcomeNotification::class => ['tenant_welcome', 'leases', self::UNSAFE],
        // Envoi : le PDF d'état des lieux signé.
        SendSignedInventoryPdf::class => ['signed_inventory_pdf', 'leases', self::UNSAFE],
        // Envoi : l'escalade d'une demande urgente aux responsables.
        EscalateUrgentMaintenanceJob::class => ['maintenance_escalation', 'leases', self::UNSAFE],
        // Envoi aux participants d'une demande d'intervention.
        NotifyMaintenanceParticipants::class => ['maintenance_participants_notice', 'leases', self::UNSAFE],
        // Notifications (envois) du domaine des baux.
        LeaseDepositRefundNotification::class => ['notification_lease_deposit_refund', 'leases', self::UNSAFE],
        LeaseEarlyTerminationNotification::class => ['notification_lease_early_termination', 'leases', self::UNSAFE],
        LeasePaymentLateFeeNotification::class => ['notification_lease_late_fee', 'leases', self::UNSAFE],
        LeaseRenewedNotification::class => ['notification_lease_renewed', 'leases', self::UNSAFE],
        LeaseRentReviewedNotification::class => ['notification_lease_rent_reviewed', 'leases', self::UNSAFE],
        TenantWelcomeNotification::class => ['notification_tenant_welcome', 'leases', self::UNSAFE],
        TenantInventoryReminderNotification::class => ['notification_tenant_inventory_reminder', 'leases', self::UNSAFE],
        AgentTenantInventoryReminderNotification::class => ['notification_agent_inventory_reminder', 'leases', self::UNSAFE],
        UrgentMaintenanceCreatedNotification::class => ['notification_urgent_maintenance', 'leases', self::UNSAFE],
        // Planifiées : relances (envois), clôture d'interventions (ne relit que les terminées non confirmées).
        'tenant-onboarding:remind' => ['tenant_onboarding_reminders', 'leases', self::UNSAFE],
        'maintenance:auto-close' => ['maintenance_auto_close', 'leases', self::SAFE],
        // Envoi : les reversements échus rappelés à leur émetteur.
        'payouts:remind-due' => ['payout_due_reminders', 'leases', self::UNSAFE],
        // Envoi : l'avis du relevé de gérance aux bailleurs.
        'payouts:send-owner-statements' => ['owner_statements', 'leases', self::UNSAFE],
        // Envoi : le résumé de la semaine aux bailleurs.
        'owners:weekly-digest' => ['owner_weekly_digest', 'leases', self::UNSAFE],
        // Écrit des événements d'engagement (échéances, rappels) que d'autres envois lisent.
        'commitments:signal' => ['commitment_signals', 'leases', self::UNSAFE],

        // ─── Facturation, abonnements, comptabilité ───────────────────────────────────────────────────────────────
        // Change le statut d'abonnement d'une agence à l'échéance de l'essai (et prévient) : unsafe.
        ProcessTrialExpirations::class => ['trial_expirations', 'billing', self::UNSAFE],
        // Argent : reconduit une période d'abonnement (idempotente d'après son en-tête, l'argent penche vers unsafe).
        RenewAgencySubscriptionPeriods::class => ['subscription_renewals', 'billing', self::UNSAFE],
        // Envoi : la relance d'une facture en retard.
        SendOverdueRemindersJob::class => ['invoice_overdue_reminders', 'billing', self::UNSAFE],
        InvoiceOverdueReminderNotification::class => ['notification_invoice_overdue', 'billing', self::UNSAFE],
        // Garde d'idempotence sur le statut du relevé.
        ParseBankStatementJob::class => ['bank_statement_parse', 'billing', self::SAFE],
        // « Un lot rejoué ne double rien » : seules les lignes encore `unmatched` se relisent.
        MatchBankStatementJob::class => ['bank_statement_match', 'billing', self::SAFE],
        MatchBankStatementLinesJob::class => ['bank_statement_match_lines', 'billing', self::SAFE],
        RematchAfterManualSettlementJob::class => ['bank_statement_rematch', 'billing', self::SAFE],
        // Envois au comptable.
        NotifyStatementFinalized::class => ['bank_statement_finalized_notice', 'billing', self::UNSAFE],
        NotifyStatementImported::class => ['bank_statement_imported_notice', 'billing', self::UNSAFE],
        // Argent : clôt les boosts, expire des lots de crédits, envoie des préavis.
        'boosts:tick' => ['boosts_tick', 'billing', self::UNSAFE],
        // Ajout seul d'un mois de l'indice : une seconde passe ne réécrit rien.
        'market-index:snapshot' => ['market_index_snapshot', 'billing', self::SAFE],

        // ─── Réservations et visites ──────────────────────────────────────────────────────────────────────────────
        // Balayages par état, relus dans le code (TCK-3071) : `ExpireBookings` ne lit que `pending` sans `expired_at`,
        // `expirePendingBookings()` que les demandes encore `pending`, et le séjour `confirmed` seul passe `completed`.
        ExpirePendingBookingsJob::class => ['booking_pending_expirations', 'bookings', self::SAFE],
        ExpireBookings::class => ['booking_expirations', 'bookings', self::SAFE],
        CompleteEndedBookingsJob::class => ['booking_completions', 'bookings', self::SAFE],
        // Import des calendriers externes : relire un flux ne fait que le réappliquer.
        SyncPropertyCalendarFeedsJob::class => ['calendar_feeds_sync', 'bookings', self::SAFE],
        SyncPropertyCalendarFeedJob::class => ['calendar_feed_sync', 'bookings', self::SAFE],
        // Envoi : le rappel d'une visite.
        SendPropertyVisitReminders::class => ['visit_reminders', 'bookings', self::UNSAFE],
        BookingExpiredNotification::class => ['notification_booking_expired', 'bookings', self::UNSAFE],

        // ─── Radar ────────────────────────────────────────────────────────────────────────────────────────────────
        // Lectures de sources et calculs : rejouer relit et recalcule. L'extraction est « idempotente : rien si
        // l'annonce n'est plus `captured` » ; extraction et vectorisation rejouées coûtent au plus un appel au modèle
        // de plus — l'évaluation d'IA, elle, rejoue une suite entière (unsafe, plus bas).
        CrawlRadarSource::class => ['radar_crawl_source', 'radar', self::SAFE],
        ExtractRadarListing::class => ['radar_extract_listing', 'radar', self::SAFE],
        RefreshRadarListing::class => ['radar_refresh_listing', 'radar', self::SAFE],
        EmbedRadarListings::class => ['radar_embed_listings', 'radar', self::SAFE],
        FingerprintRadarSourcePhotos::class => ['radar_fingerprint_photos', 'radar', self::SAFE],
        PrepareRadarListingPhotos::class => ['radar_prepare_photos', 'radar', self::SAFE],
        RefreshRadarDemandTargets::class => ['radar_demand_targets', 'radar', self::SAFE],
        // « Rejoué, le job ne publie rien deux fois » (sous verrou, annonces encore `consented` seules).
        PublishClaimedRadarListings::class => ['radar_publish_claimed', 'radar', self::SAFE],
        // « Idempotent : ne touche que ce qui est encore dû, sous verrou. »
        PurgeRadarAdvertiser::class => ['radar_purge_advertiser', 'radar', self::SAFE],
        // « Rien si la réponse n'est plus `pending`. »
        VerifyRadarConsentReply::class => ['radar_verify_consent', 'radar', self::SAFE],
        // « Retransmettre un fil déjà transmis ne fait rien. »
        TransmitTakenBackConversations::class => ['radar_transmit_conversations', 'radar', self::SAFE],
        'radar:crawl' => ['radar_crawl', 'radar', self::SAFE],
        'radar:embed-listings' => ['radar_embed', 'radar', self::SAFE],
        'radar:observe-sources' => ['radar_observe_sources', 'radar', self::SAFE],
        'radar:count-natures' => ['radar_count_natures', 'radar', self::SAFE],
        'radar:purge' => ['radar_purge', 'radar', self::SAFE],
        'radar:refresh-demand-targets' => ['radar_refresh_demand_targets', 'radar', self::SAFE],

        // ─── Conformité, données personnelles, documents ──────────────────────────────────────────────────────────
        // Construit une archive et l'annonce à son demandeur : un doublon d'avis, unsafe.
        ProcessDataExport::class => ['data_export', 'compliance', self::UNSAFE],
        BatirLArchiveDuCoffreJob::class => ['vault_archive', 'compliance', self::UNSAFE],
        ExportActivityLogJob::class => ['activity_log_export', 'compliance', self::UNSAFE],
        ActivityLogExportReadyNotification::class => ['notification_activity_log_export_ready', 'compliance', self::UNSAFE],
        // Purges : ne suppriment que ce qui est échu.
        PurgeExpiredDataExports::class => ['data_exports_purge', 'compliance', self::SAFE],
        PurgeExpiredActivityLogExports::class => ['activity_log_exports_purge', 'compliance', self::SAFE],
        PurgerLesArchivesDuCoffre::class => ['vault_archives_purge', 'compliance', self::SAFE],
        // Effacement de comptes et ses rappels J-N : irréversible et envoie.
        'account:execute-deletions' => ['account_deletions', 'compliance', self::UNSAFE],
        AccountDeletionReminderNotification::class => ['notification_account_deletion_reminder', 'compliance', self::UNSAFE],
        AccountDeletionRequestedNotification::class => ['notification_account_deletion_requested', 'compliance', self::UNSAFE],
        AccountDeletionStepUpCodeNotification::class => ['notification_account_deletion_code', 'compliance', self::UNSAFE],
        LinkedAccountCodeNotification::class => ['notification_linked_account_code', 'compliance', self::UNSAFE],
        // Relance puis expire des dossiers KYC : envoie.
        'kyc:expire-dossiers' => ['kyc_expirations', 'compliance', self::UNSAFE],
        AgencyUpgradeKycReminderNotification::class => ['notification_kyc_reminder', 'compliance', self::UNSAFE],
        // Envoi : une pièce qui expire.
        'documents:remind-expiring' => ['documents_expiring_reminders', 'compliance', self::UNSAFE],
        // « Signale une fois chaque demande » : la marque posée, une seconde passe ne signale rien.
        'privacy:flag-due-soon' => ['privacy_requests_due_soon', 'compliance', self::SAFE],
        // Purges de rétention : ne suppriment que ce qui est échu.
        'kyc:prune-ended-pieces' => ['kyc_pieces_prune', 'compliance', self::SAFE],
        'crm:prune-contact-leads' => ['contact_leads_prune', 'compliance', self::SAFE],
        'account:prune-consent-proofs' => ['consent_proofs_prune', 'compliance', self::SAFE],
        'audit:prune-activity-log' => ['activity_log_prune', 'compliance', self::SAFE],
        'pont:effacer-numeros' => ['bridge_numbers_erase', 'compliance', self::SAFE],
        'exports:purge-files' => ['export_files_purge', 'compliance', self::SAFE],
        'properties:purge-daily-views' => ['property_daily_views_purge', 'compliance', self::SAFE],

        // ─── Notifications et envois ──────────────────────────────────────────────────────────────────────────────
        // Envois : résumés, alertes, SMS, rappels.
        SendNotificationDigestJob::class => ['notification_digest', 'notifications', self::UNSAFE],
        BuildUserDigestJob::class => ['notification_user_digest', 'notifications', self::UNSAFE],
        NotificationDigestMail::class => ['mail_notification_digest', 'notifications', self::UNSAFE],
        SendSavedSearchAlerts::class => ['saved_search_alerts', 'notifications', self::UNSAFE],
        SendFavoriteChangeAlerts::class => ['favorite_change_alerts', 'notifications', self::UNSAFE],
        SendDeferredSmsJob::class => ['deferred_sms', 'notifications', self::UNSAFE],
        SendSmsAfterLateWhatsappFailureJob::class => ['sms_after_whatsapp_failure', 'notifications', self::UNSAFE],
        SendAdminAlert::class => ['admin_alert', 'notifications', self::UNSAFE],
        SendTaskDueReminders::class => ['task_due_reminders_job', 'notifications', self::UNSAFE],
        TaskDueReminderNotification::class => ['notification_task_due', 'notifications', self::UNSAFE],
        // La demande d'alerte du public n'est pas rejouée (son en-tête) : la purge à 48 h l'efface.
        RecordPublicSearchAlert::class => ['public_search_alert', 'notifications', self::UNSAFE],
        // Accusés WhatsApp : le statut est idempotent, mais un échec met en file le SMS de repli — un envoi : unsafe.
        UpdateWhatsappDeliveryStatusJob::class => ['whatsapp_delivery_status', 'notifications', self::UNSAFE],
        // Rejoué, il ne reprend que ceux qui n'ont rien reçu ; mais ce sont des envois.
        PrevenirLesTiersDeLaSuspension::class => ['agency_suspension_client_notice', 'notifications', self::UNSAFE],
        // Notifications de compte, d'agence, de bien, d'administration : des envois.
        AgencyAdminActivationNotification::class => ['notification_agency_admin_activation', 'notifications', self::UNSAFE],
        AgencyUpgradeApprovedNotification::class => ['notification_agency_upgrade_approved', 'notifications', self::UNSAFE],
        AgencyUpgradeRejectedNotification::class => ['notification_agency_upgrade_rejected', 'notifications', self::UNSAFE],
        AgencyUpgradeRequestSubmittedNotification::class => ['notification_agency_upgrade_submitted', 'notifications', self::UNSAFE],
        CodedNotification::class => ['notification_coded', 'notifications', self::UNSAFE],
        InvitationAcceptedNotification::class => ['notification_invitation_accepted', 'notifications', self::UNSAFE],
        PropertyApprovedNotification::class => ['notification_property_approved', 'notifications', self::UNSAFE],
        PropertyProposedNotification::class => ['notification_property_proposed', 'notifications', self::UNSAFE],
        PropertyRejectedNotification::class => ['notification_property_rejected', 'notifications', self::UNSAFE],
        RegistrationConfirmationNotification::class => ['notification_registration_confirmation', 'notifications', self::UNSAFE],
        ResetPasswordNotification::class => ['notification_reset_password', 'notifications', self::UNSAFE],
        SuperAdminAcceptedBroadcast::class => ['notification_super_admin_accepted', 'notifications', self::UNSAFE],
        SuperAdminInvitedBroadcast::class => ['notification_super_admin_invited', 'notifications', self::UNSAFE],
        // Planifiées : seuils d'alerte (envois), rappels de tâches et d'invitations (envois).
        'dashboard:check-alerts' => ['threshold_alerts', 'notifications', self::UNSAFE],
        'tasks:send-due-reminders' => ['task_due_reminders', 'notifications', self::UNSAFE],
        'invitations:remind' => ['invitation_reminders', 'notifications', self::UNSAFE],
        // Ne relit que les invitations échues encore ouvertes.
        'invitations:expire' => ['invitation_expirations', 'notifications', self::SAFE],
        // Lecture des accusés Mtarget : réappliquer un accusé ne change rien.
        'sms:pull-mtarget-dlr' => ['sms_delivery_reports', 'notifications', self::SAFE],
        // Purges.
        'notifications:prune-delivery-attempts' => ['delivery_attempts_prune', 'notifications', self::SAFE],
        'notifications:prune-read' => ['read_notifications_prune', 'notifications', self::SAFE],

        // ─── Messagerie, CRM, copilote ────────────────────────────────────────────────────────────────────────────
        // Envois : l'avis d'un message neuf, le relais vers le pont, le résumé de prospects.
        NotifyNewMessageJob::class => ['new_message_notice', 'messaging', self::UNSAFE],
        RelayerMessageAuPont::class => ['bridge_relay', 'messaging', self::UNSAFE],
        SendProspectMatchDigest::class => ['prospect_match_digest', 'messaging', self::UNSAFE],
        // « Un lien vivant n'est pas réémis » ; sans la même mention pour l'autre, dans le doute unsafe.
        EmettreLesLiensALaJonction::class => ['action_links_on_join', 'messaging', self::SAFE],
        EmettreLesLiensDAction::class => ['action_links', 'messaging', self::UNSAFE],
        // « Une demande ne se rejoue pas seule : le lecteur la refait » — et chaque appel coûte.
        DemanderAuCopilote::class => ['copilot_request', 'messaging', self::UNSAFE],
        TranscrireLaNoteVocale::class => ['voice_note_transcription', 'messaging', self::UNSAFE],
        'messaging:purge-copilot-proposals' => ['copilot_proposals_purge', 'messaging', self::SAFE],

        // ─── Recherche, référencement, médias des biens ───────────────────────────────────────────────────────────
        // Index et étiquettes recalculés : rejouer recalcule.
        SyncAgencyPropertiesSearchIndex::class => ['agency_search_index_sync', 'search', self::SAFE],
        RefreshSearchAliases::class => ['search_aliases_refresh_job', 'search', self::SAFE],
        RefreshNewBuildSearchLabel::class => ['new_build_search_label', 'search', self::SAFE],
        RefreshDirectoryResponseTimes::class => ['directory_response_times', 'search', self::SAFE],
        RevalidatePublicPropertyPage::class => ['public_property_page_revalidate', 'search', self::SAFE],
        // Signal IndexNow : un second signal est sans effet.
        NotifierLaPageDuLieu::class => ['place_page_indexnow', 'search', self::SAFE],
        // Conversions et filigranes d'images : recalculés à l'identique.
        ApplyWatermarkJob::class => ['media_watermark', 'search', self::SAFE],
        RegenerateAgencyWatermarksJob::class => ['media_agency_watermarks', 'search', self::SAFE],
        RegeneratePhotoConversionsJob::class => ['media_photo_conversions', 'search', self::SAFE],
        ConvertPhotoConversionsToWebpJob::class => ['media_webp_conversions', 'search', self::SAFE],
        ComputePhotoFingerprintJob::class => ['media_photo_fingerprint', 'search', self::SAFE],
        'search-alerts:purge-unconfirmed' => ['search_alerts_purge', 'search', self::SAFE],
        'search:purge-journal' => ['search_journal_purge', 'search', self::SAFE],
        'search:build-suggestions' => ['search_suggestions_build', 'search', self::SAFE],
        'search:refresh-aliases' => ['search_aliases_refresh', 'search', self::SAFE],
        'users:public-slugs' => ['public_slugs', 'search', self::SAFE],

        // ─── Système ─────────────────────────────────────────────────────────────────────────────────────────────
        // Un battement, une sonde, un instantané : rejouer réécrit la même valeur.
        RecordQueueHeartbeat::class => ['queue_heartbeat', 'system', self::SAFE],
        'health:probe' => ['health_probe', 'system', self::SAFE],
        'scheduler:snapshot' => ['scheduler_snapshot', 'system', self::SAFE],
        // « Rejoué, il réécrit la même ligne. »
        SnapshotPlatformMetricsJob::class => ['platform_metrics_snapshot', 'system', self::SAFE],
        // Un export de rapport annoncé à son demandeur : unsafe.
        GenerateReportExport::class => ['report_export', 'system', self::UNSAFE],
        PurgeExpiredReportExports::class => ['report_exports_purge', 'system', self::SAFE],
        // Délégations de rôle : `readyToActivate()` puis `readyToExpire()`, des portées par état (relu, TCK-3071).
        ProcessRoleDelegationsJob::class => ['role_delegations', 'system', self::SAFE],
        // Une évaluation d'IA coûte à chaque appel.
        RunAiEvaluation::class => ['ai_evaluation', 'system', self::UNSAFE],
        'ai:eval --all' => ['ai_evaluation_nightly', 'system', self::UNSAFE],
        // Écrit les alertes d'exploitation à leur transition : une seconde passe se tait.
        'alerts:evaluate' => ['operational_alerts', 'system', self::SAFE],
        // Ferme les impersonations échues.
        'impersonation:close-expired' => ['impersonation_close_expired', 'system', self::SAFE],
        // Purges techniques.
        'media:cleanup' => ['media_cleanup', 'system', self::SAFE],
        'wizard-drafts:purge' => ['wizard_drafts_purge', 'system', self::SAFE],
        'webhooks:prune' => ['webhooks_prune', 'system', self::SAFE],
        'web-vitals:prune' => ['web_vitals_prune', 'system', self::SAFE],
        'queue:prune-failed --hours=720' => ['failed_jobs_prune', 'system', self::SAFE],
        'queue:prune-batches' => ['job_batches_prune', 'system', self::SAFE],
        'sanctum:prune-expired --hours=24' => ['tokens_prune', 'system', self::SAFE],
        'sessions:prune-idle --hours=24' => ['sessions_prune', 'system', self::SAFE],
        'auth:clear-resets activations' => ['activation_links_prune', 'system', self::SAFE],
        "model:prune --model='App\\Models\\AlertTrigger'" => ['alert_triggers_prune', 'system', self::SAFE],
    ];

    /**
     * L'entrée d'une classe ou d'une tâche planifiée ; `null` quand elle est absente du catalogue.
     *
     * @return array{key: string, domain: string, replay: string}|null
     */
    public static function entree(?string $type): ?array
    {
        if ($type === null || ! isset(self::TACHES[$type])) {
            return null;
        }
        [$key, $domain, $replay] = self::TACHES[$type];

        return ['key' => $key, 'domain' => $domain, 'replay' => $replay];
    }

    /**
     * La forme rendue par l'API : `{type, key|null, domain|null, replay: safe|unsafe|unknown}`.
     *
     * @return array{type: ?string, key: ?string, domain: ?string, replay: string}
     */
    public static function decrire(?string $type): array
    {
        $entree = self::entree($type);

        return [
            'type' => $type,
            'key' => $entree['key'] ?? null,
            'domain' => $entree['domain'] ?? null,
            'replay' => $entree['replay'] ?? self::UNKNOWN,
        ];
    }

    /** Sûre seulement si le catalogue le dit : `unknown` se traite comme `unsafe`. */
    public static function rejouableSansRisque(?string $type): bool
    {
        return (self::entree($type)['replay'] ?? self::UNKNOWN) === self::SAFE;
    }

    /** @return list<string> */
    public static function types(): array
    {
        return array_keys(self::TACHES);
    }
}
