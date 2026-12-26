<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3908 (P334.04, ADR-0044 amendé le 2026-12-26) — qui a décidé l'effacement : la personne ou la plateforme, et
 * l'opérateur qui l'a posé.
 *
 * Une demande encore en cours reçoit son origine de la DERNIÈRE ligne `account.deletion.requested` du journal : c'est elle
 * qui décrit la demande telle qu'elle est, une seconde demande la réécrivant jusqu'ici (P334.05). Sans ligne, l'origine
 * reste nulle, et se lit comme avant : une demande de la personne.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('account_deletion_requests', function (Blueprint $table): void {
            // `string` + enum applicative (`AccountDeletionOrigin`), jamais `enum()` (ADR-0007).
            $table->string('origin', 16)->nullable();
            $table->foreignId('decided_by_id')->nullable()
                ->constrained('users', 'id', 'account_deletion_requests_decided_by_fk')->nullOnDelete();
        });

        DB::update(<<<'SQL'
            UPDATE account_deletion_requests AS r
            SET origin = CASE WHEN j.step_up = 'operator' THEN 'platform' ELSE 'user' END,
                decided_by_id = CASE WHEN j.step_up = 'operator' THEN u.id END
            FROM (
                SELECT DISTINCT ON (subject_id) subject_id, causer_id, properties->>'step_up' AS step_up
                FROM activity_log
                WHERE event = 'account.deletion.requested'
                  AND subject_type = 'App\Models\AccountDeletionRequest'
                ORDER BY subject_id, id DESC
            ) AS j
            LEFT JOIN users AS u ON u.id = j.causer_id
            WHERE j.subject_id = r.id
              AND r.executed_at IS NULL
              AND j.step_up IS NOT NULL
            SQL);
    }

    public function down(): void
    {
        Schema::table('account_deletion_requests', function (Blueprint $table): void {
            $table->dropForeign('account_deletion_requests_decided_by_fk');
            $table->dropColumn(['origin', 'decided_by_id']);
        });
    }
};
