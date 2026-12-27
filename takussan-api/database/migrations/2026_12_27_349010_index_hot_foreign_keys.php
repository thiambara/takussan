<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-349 — neuf clés étrangères que des lectures chaudes filtrent sans index (PostgreSQL n'en crée pas tout seul).
 *
 * Mesuré le 2026-12-27 sur une base gonflée en ordre aléatoire : sans eux, l'accueil du locataire, le fil d'un client
 * ou la pose d'une visite parcourent la table entière. Chaque lecture servie, son relevé, et les clés nues écartées
 * avec leur raison : `docs/backlog/tickets/done/TCK-349-*.md`.
 */
return new class extends Migration
{
    /** Nom explicite → table et colonnes ; la date en second sert le tri ou la fenêtre de la même lecture. */
    private const INDEX = [
        'property_visits_customer_scheduled_idx' => ['property_visits', ['customer_id', 'scheduled_at']],
        'property_visits_agent_scheduled_idx' => ['property_visits', ['agent_id', 'scheduled_at']],
        'lease_payments_payer_due_idx' => ['lease_payments', ['payer_id', 'due_date']],
        'lease_payments_platform_payout_idx' => ['lease_payments', ['platform_payout_id']],
        'booking_payments_platform_payout_idx' => ['booking_payments', ['platform_payout_id']],
        'reviews_author_idx' => ['reviews', ['author_id']],
        'maintenance_requests_requester_idx' => ['maintenance_requests', ['requester_id']],
        'documents_uploaded_by_idx' => ['documents', ['uploaded_by']],
        'properties_parent_idx' => ['properties', ['parent_id']],
    ];

    public function up(): void
    {
        foreach (self::INDEX as $nom => [$table, $colonnes]) {
            Schema::table($table, static fn (Blueprint $t) => $t->index($colonnes, $nom));
        }
    }

    public function down(): void
    {
        foreach (self::INDEX as $nom => [$table, $colonnes]) {
            Schema::table($table, static fn (Blueprint $t) => $t->dropIndex($nom));
        }
    }
};
