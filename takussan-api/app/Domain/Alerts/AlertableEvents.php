<?php

namespace App\Domain\Alerts;

/**
 * Les événements sur lesquels une règle d'alerte peut porter — des CLÉS, que le front traduit
 * (`superAdmin.alerts.events.<clé>`). TCK-600 : l'API servait un libellé français par entrée, et le
 * catalogue s'arrêtait à six gestes ; ni la remise à zéro d'une 2FA, ni le blocage d'un compte, ni
 * les reversements n'étaient alertables (une règle était refusée à la création et ne serait pas
 * partie). Un nom ajouté ici doit être celui qu'écrit `->event('…')`.
 */
class AlertableEvents
{
    /**
     * @return list<string>
     */
    public static function keys(): array
    {
        return [
            // Impersonation (ADR-0055) — le début, et la fin quelle qu'en soit la cause.
            'super_admin_impersonation_started',
            'super_admin_impersonation_stopped',
            // Agences (ADR-0048).
            'super_admin_agency_suspended',
            'super_admin_agency_reinstated',
            'super_admin_agency_reopened',
            'super_admin_agency_admin_named',
            // Comptes.
            'super_admin_user_blocked',
            'super_admin_user_reactivated',
            'super_admin_user_erasure_requested',
            'super_admin_password_reset_forced',
            'super_admin_2fa_reset',
            'super_admin_sessions_revoked',
            'super_admin_account_unlocked',
            'super_admin_data_export_requested',
            // TCK-589 — `TwoFactorController::disable` (événement nommé).
            'two_factor_disabled',
            // Opérateurs (ADR-0047).
            'super_admin_invited',
            'super_admin_operator_revoked',
            // TCK-3081 — le niveau d'un opérateur a changé (ADR-0047, amendement du 2026-12-03).
            'super_admin_operator_level_changed',
            // Configuration.
            'super_admin_setting_updated',
            'super_admin_feature_flag_updated',
            'super_admin_integration_updated',
            // Reversements — noms écrits par `PlatformPayoutService` (coordination TCK-594).
            'super_admin_payout_approved',
            'super_admin_payout_marked_paid',
            'super_admin_payout_cancelled',
            'super_admin_payout_period_closed',
            // Exploitation — écrits par `alerts:evaluate` à la transition seulement.
            'ops_failed_jobs_spike',
            'ops_queue_stalled',
            'ops_health_degraded',
            // TCK-772 — écrit par `failed()` des jobs d'argent et de bail (`AlertsOnFirstFailure`).
            'ops_critical_job_failed',
            // TCK-606 — un webhook AUTHENTIFIÉ dont le traitement a échoué (`WebhookProcessingFailed`).
            'webhook_processing_failed',
            // TCK-2393 (ADR-0083 §4) — l'annonce source d'un bien publié a disparu de son site (`RadarSourceWatch`).
            'radar_source_listing_gone',
            // TCK-2432 — le titulaire n'a pas dit, dans le délai, si le bien est toujours disponible : retrait PROPOSÉ (`RadarAvailabilityCheck`).
            'radar_withdrawal_proposed',
            // TCK-3081 — une demande de droits ouverte à 3 jours (ou moins) de son échéance (`privacy:flag-due-soon`).
            // Sans préfixe `ops_` : famille `securite`, lue par le seul `super_admin`.
            'privacy_request_due_soon',
        ];
    }

    public static function has(string $event): bool
    {
        return in_array($event, self::keys(), true);
    }

    /** TCK-3034 (ADR-0142 § 7) — les quatre familles du journal des alertes, et ce qui les lit. */
    public const FAMILY_EXPLOITATION = 'exploitation';

    public const FAMILY_ARGENT = 'argent';

    public const FAMILY_SECURITE = 'securite';

    public const FAMILY_RADAR = 'radar';

    /** @return list<string> */
    public static function families(): array
    {
        return [self::FAMILY_EXPLOITATION, self::FAMILY_ARGENT, self::FAMILY_SECURITE, self::FAMILY_RADAR];
    }

    /**
     * La famille d'un événement du catalogue. Tout ce qui n'est ni exploitation, ni argent, ni Radar est un geste
     * sur les comptes, les agences, les opérateurs ou la configuration : `securite`, la famille la plus fermée
     * (`super_admin` seul) — un événement neuf mal rangé est donc caché, jamais montré.
     */
    public static function family(string $event): string
    {
        return match (true) {
            str_starts_with($event, 'ops_'), $event === 'webhook_processing_failed' => self::FAMILY_EXPLOITATION,
            str_starts_with($event, 'super_admin_payout_') => self::FAMILY_ARGENT,
            str_starts_with($event, 'radar_') => self::FAMILY_RADAR,
            default => self::FAMILY_SECURITE,
        };
    }

    /** @return list<string> les clés du catalogue d'une famille */
    public static function ofFamily(string $family): array
    {
        return array_values(array_filter(self::keys(), fn (string $event): bool => self::family($event) === $family));
    }

    /**
     * Une alerte d'ÉTAT (écrite par `alerts:evaluate` à sa transition) se résout seule quand l'état revient ; les
     * autres restent à voir jusqu'à ce qu'un opérateur les marque vues.
     */
    public static function isState(string $event): bool
    {
        return in_array($event, ['ops_failed_jobs_spike', 'ops_queue_stalled', 'ops_health_degraded'], true);
    }

    /**
     * Ce qu'un déclenchement garde de `activity.properties` : une LISTE BLANCHE par événement, vide par défaut.
     * Jamais un motif (`reason`), une ancienne ou nouvelle valeur de réglage, une adresse (`target_email`), un
     * lien d'annonce : le journal des alertes se lit à des niveaux où le journal d'audit ne se lit pas.
     *
     * @return list<string>
     */
    public static function detailKeys(string $event): array
    {
        return match ($event) {
            'ops_failed_jobs_spike' => ['failed_jobs_1h', 'threshold'],
            'ops_queue_stalled' => ['queue_status', 'oldest_pending_seconds', 'workers_status'],
            'ops_health_degraded' => ['status', 'failing'],
            'ops_critical_job_failed' => ['job'],
            'webhook_processing_failed' => ['webhook_log_id', 'channel', 'provider', 'agency_id', 'error_code'],
            'super_admin_payout_approved',
            'super_admin_payout_marked_paid',
            'super_admin_payout_cancelled',
            // Le montant se lit sur le reversement lui-même (décimal tel qu'en base), pas dans les propriétés.
            'super_admin_payout_period_closed' => ['agency_id'],
            'super_admin_impersonation_started' => ['session_id', 'expires_at'],
            'super_admin_impersonation_stopped' => ['session_id', 'end_reason', 'duration_seconds'],
            'super_admin_agency_suspended', 'super_admin_agency_reinstated', 'super_admin_agency_reopened' => ['old_status', 'new_status'],
            // TCK-3738 — ni le motif, ni la personne.
            'super_admin_agency_admin_named' => ['outcome'],
            'super_admin_user_erasure_requested' => ['scheduled_for'],
            'super_admin_sessions_revoked' => ['revoked_count', 'revoked_token_id'],
            'super_admin_data_export_requested' => ['target_user_id'],
            'super_admin_invited', 'super_admin_operator_revoked' => ['level'],
            // TCK-3081 — jamais le motif.
            'super_admin_operator_level_changed' => ['from', 'to'],
            'super_admin_setting_updated', 'super_admin_feature_flag_updated' => ['key'],
            'super_admin_integration_updated' => ['credential_fields_changed', 'is_active_changed'],
            'radar_source_listing_gone' => ['property_id', 'radar_listing_id', 'source_site', 'property_public', 'other_sources_online'],
            'radar_withdrawal_proposed' => ['property_id', 'radar_listing_id', 'answer_days'],
            // TCK-3081 — jamais le nom ni le contact du demandeur.
            'privacy_request_due_soon' => ['type', 'due_at'],
            default => [],
        };
    }
}
