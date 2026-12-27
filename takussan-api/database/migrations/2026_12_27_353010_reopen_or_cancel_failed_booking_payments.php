<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * TCK-4049 (P353.01, ADR-0160, « Reprise des données ») — un échec ne s'écrit plus sur l'acompte, mais sur son checkout.
 * Les lignes déjà `failed` : `cancelled` si leur réservation est fermée, ou si une autre ligne de même nature est payée, en
 * attente, ou en échec plus récente (une seule ligne ouverte par nature) ; `pending` sinon. L'échec reste daté sur le checkout.
 * Aucune ligne payée n'est touchée.
 *
 * `down()` ne rend `failed` qu'aux lignes marquées et restées dans l'état écrit ici.
 */
return new class extends Migration
{
    private const TRACE = "jsonb_set(
        jsonb_set(COALESCE(bp.metadata, '{}'::jsonb), '{gateway}',
            jsonb_build_object('last_failed_at', to_jsonb(to_char(bp.updated_at, 'YYYY-MM-DD\"T\"HH24:MI:SS\"+00:00\"'))) || COALESCE(bp.metadata->'gateway', '{}'::jsonb)),
        '{reprise_failed}', to_jsonb(?::text))";

    public function up(): void
    {
        DB::update("
            UPDATE booking_payments bp SET status = 'cancelled', metadata = ".self::TRACE."
            FROM bookings b
            WHERE b.id = bp.booking_id AND bp.status = 'failed' AND (
                b.status IN ('cancelled', 'rejected', 'expired')
                OR EXISTS (
                    SELECT 1 FROM booking_payments autre
                    WHERE autre.booking_id = bp.booking_id AND autre.payment_type = bp.payment_type AND autre.id <> bp.id
                      AND autre.deleted_at IS NULL
                      AND (autre.status IN ('paid', 'pending') OR (autre.status = 'failed' AND autre.id > bp.id))
                )
            )", ['cancelled']);

        DB::update("UPDATE booking_payments bp SET status = 'pending', metadata = ".self::TRACE." WHERE bp.status = 'failed'", ['pending']);
    }

    public function down(): void
    {
        DB::update("UPDATE booking_payments SET status = 'failed' WHERE metadata->>'reprise_failed' = status");
        DB::update("UPDATE booking_payments SET metadata = metadata - 'reprise_failed' WHERE jsonb_exists(metadata, 'reprise_failed')");
    }
};
