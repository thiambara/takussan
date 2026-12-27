<?php

namespace Tests\Feature\Database;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * TCK-349 — les clés étrangères que des lectures chaudes filtrent portent un index utilisable.
 *
 * La liste n'est pas dérivée : la plupart des clés nues ne méritent rien, seule la mesure le dit. Le relevé et les
 * clés écartées sont dans le ticket. Une ligne de cette liste ne se retire qu'avec la lecture qu'elle sert.
 */
class HotForeignKeysAreIndexedTest extends TestCase
{
    use RefreshDatabase;

    /** @return array<string, array{string, list<string>}> table, puis colonnes de tête attendues, dans l'ordre */
    public static function clesChaudes(): array
    {
        return [
            'fil et relances d\'un client' => ['property_visits', ['customer_id', 'scheduled_at']],
            'créneau et agenda d\'un agent' => ['property_visits', ['agent_id', 'scheduled_at']],
            'échéances d\'un locataire' => ['lease_payments', ['payer_id', 'due_date']],
            'loyers d\'un reversement' => ['lease_payments', ['platform_payout_id']],
            'réservations d\'un reversement' => ['booking_payments', ['platform_payout_id']],
            'avis d\'un auteur' => ['reviews', ['author_id']],
            'interventions d\'un demandeur' => ['maintenance_requests', ['requester_id']],
            'documents d\'un déposant' => ['documents', ['uploaded_by']],
            'sous-biens d\'un bien' => ['properties', ['parent_id']],
        ];
    }

    /** @param  list<string>  $colonnes */
    #[DataProvider('clesChaudes')]
    public function test_la_cle_chaude_porte_un_index_utilisable(string $table, array $colonnes): void
    {
        $index = array_map(
            static fn (object $i): array => explode(',', $i->colonnes),
            DB::select(<<<'SQL'
                SELECT string_agg(a.attname, ',' ORDER BY k.rang) AS colonnes
                FROM pg_index i
                CROSS JOIN LATERAL unnest(i.indkey::int2[]) WITH ORDINALITY AS k(attnum, rang)
                JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
                WHERE i.indrelid = ?::regclass AND i.indpred IS NULL AND i.indisvalid
                GROUP BY i.indexrelid
            SQL, [$table]),
        );

        $utilisables = array_filter($index, static fn (array $i): bool => array_slice($i, 0, count($colonnes)) === $colonnes);

        $this->assertNotEmpty($utilisables, sprintf('%s : aucun index non partiel ne commence par (%s).', $table, implode(', ', $colonnes)));
    }
}
