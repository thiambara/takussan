<?php

namespace Tests\Feature\Api;

use App\Jobs\Audit\ExportActivityLogJob;
use App\Models\Activity;
use App\Models\Agency;
use App\Models\User;
use App\Support\Audit\PropertyRedactor;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Tests\ApiTestCase;

/**
 * Feature tests for GET /api/activity-logs/export (TCK-104).
 *
 * Covers: CSV/XLSX format, agency scope isolation, date validation,
 * async fallback for > 5000 rows, and export audit hook.
 */
class ActivityLogExporterTest extends ApiTestCase
{
    use RefreshDatabase;

    // ─── helpers ───────────────────────────────────────────────────────────────

    /**
     * TCK-601 — le journal d'une agence est celui de ses SUJETS : une ligne sur un `User` n'est
     * rattachée à aucune agence. `$agency` donne à la ligne un sujet de l'agence voulue.
     */
    private function makeLog(User $causer, string $event = 'created', ?Agency $agency = null): Activity
    {
        return Activity::create([
            'log_name' => 'default',
            'description' => $event,
            'event' => $event,
            'subject_type' => $agency !== null ? Agency::class : User::class,
            'subject_id' => $agency !== null ? $agency->id : $causer->id,
            'causer_type' => User::class,
            'causer_id' => $causer->id,
        ]);
    }

    // ─── AC1 — CSV streamé avec bonnes colonnes ────────────────────────────────

    public function test_agency_admin_gets_csv_with_correct_columns(): void
    {
        $agency = Agency::factory()->create();
        $admin = $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $this->makeLog($admin);

        $response = $this->apiGet('/api/activity-logs/export?format=csv');

        $response->assertOk();
        $response->assertHeader('Content-Type', 'text/csv; charset=UTF-8');

        $body = $response->streamedContent();
        // All required columns must appear in the header row.
        foreach (['id', 'logged_at', 'causer_id', 'causer_name', 'causer_role', 'event', 'subject_type', 'subject_id', 'description'] as $col) {
            $this->assertStringContainsString($col, $body, "Column {$col} missing from CSV header");
        }
    }

    /**
     * TCK-1703 (P108.02) — aucun chemin n'écrit l'IP au journal : la colonne `ip_address` sortait
     * vide dans tout export. Elle n'est plus annoncée.
     */
    public function test_l_export_n_annonce_pas_de_colonne_que_rien_n_ecrit(): void
    {
        $agency = Agency::factory()->create();
        $admin = $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $this->makeLog($admin);

        $entete = strtok($this->apiGet('/api/activity-logs/export?format=csv')->streamedContent(), "\n");

        $this->assertStringContainsString('properties_diff', $entete);
        $this->assertStringNotContainsString('ip_address', $entete);
    }

    /** TCK-4102 — la liste à l'écran ignore la casse (TCK-1840) ; l'export la distinguait et rendait un fichier vide. */
    public function test_l_export_cherche_comme_la_liste(): void
    {
        $agency = Agency::factory()->create();
        $admin = $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $ligne = $this->makeLog($admin, 'Statut modifié', $agency);

        $this->assertStringContainsString(
            'Statut modifié',
            $this->apiGet('/api/activity-logs/export?format=csv&filter[search]='.urlencode('STATUT'))->assertOk()->streamedContent(),
        );
        $this->assertModelExists($ligne);
    }

    // ─── AC2 — XLSX valide ─────────────────────────────────────────────────────

    public function test_agency_admin_gets_xlsx_file(): void
    {
        $agency = Agency::factory()->create();
        $admin = $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $this->makeLog($admin);

        $response = $this->apiGet('/api/activity-logs/export?format=xlsx');

        $response->assertOk();
        $contentType = (string) $response->headers->get('Content-Type');
        $this->assertTrue(
            str_contains($contentType, 'spreadsheetml') || str_contains($contentType, 'officedocument'),
            "Expected XLSX Content-Type, got: {$contentType}",
        );
    }

    // ─── AC3 — agent (non admin) → 403 ────────────────────────────────────────

    public function test_agent_role_is_forbidden(): void
    {
        $this->apiActingAsRole('agent');
        $this->apiGet('/api/activity-logs/export?format=csv')->assertForbidden();
    }

    // ─── AC4 — agency scoping ─────────────────────────────────────────────────

    public function test_agency_admin_does_not_see_logs_from_another_agency(): void
    {
        $agencyA = Agency::factory()->create();
        $agencyB = Agency::factory()->create();

        $adminA = $this->apiActingAsRole('agency_admin', ['agency' => $agencyA]);
        $userB = User::factory()->create([
            'agency_id' => $agencyB->id,
            'email' => 'unique-agencyB-user@example-b.test',
            'first_name' => 'TemoinB', 'last_name' => 'AgenceB',
        ]);

        // Log by agencyA user.
        $this->makeLog($adminA, 'created', $agencyA);

        // Log by agencyB user — must NOT be visible to adminA.
        $this->makeLog($userB, 'created', $agencyB);

        $body = $this->apiGet('/api/activity-logs/export?format=csv')
            ->assertOk()
            ->streamedContent();

        // adminA's own log is visible — by name, never by address (TCK-613).
        $this->assertStringContainsString($adminA->full_name, $body);
        $this->assertStringNotContainsString((string) $adminA->email, $body);
        // agencyB user's log must NOT appear (cross-agency isolation).
        $this->assertStringNotContainsString('TemoinB AgenceB', $body);
        $this->assertStringNotContainsString('unique-agencyB-user@example-b.test', $body);
    }

    // ─── AC5 — date range validation ──────────────────────────────────────────

    public function test_date_from_after_date_to_returns_422(): void
    {
        $this->apiActingAsRole('agency_admin');

        $this->apiGet('/api/activity-logs/export?format=csv&filter[date_from]=2026-04-20&filter[date_to]=2026-04-01')
            ->assertUnprocessable();
    }

    public function test_date_range_over_one_year_returns_422(): void
    {
        $this->apiActingAsRole('agency_admin');

        $this->apiGet('/api/activity-logs/export?format=csv&filter[date_from]=2025-01-01&filter[date_to]=2026-06-01')
            ->assertUnprocessable();
    }

    /**
     * P188.01 (TCK-1854) — une borne illisible avec l'autre borne remplie rend 422 sur la borne,
     * et non 500 : le rappel `after()` ne relit pas une valeur que la règle `date` a déjà refusée.
     */
    public function test_une_borne_illisible_avec_l_autre_borne_rend_422(): void
    {
        $this->apiActingAsRole('agency_admin');

        $this->apiGet('/api/activity-logs/export?format=csv&filter[date_from]=abc&filter[date_to]=2026-01-01')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['filter.date_from']);
        $this->apiGet('/api/activity-logs/export?format=csv&filter[date_from][]=x&filter[date_to]=2026-01-01')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['filter.date_from']);
        $this->apiGet('/api/activity-logs/export?format=csv&filter[date_from]=2026-01-01&filter[date_to]=abc')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['filter.date_to']);
    }

    /**
     * P188.02 (TCK-1856) — la borne d'un an se juge sur la plage EXPORTÉE : une borne absente
     * prend son défaut (`date_to` aujourd'hui, `date_from` trente jours plus tôt), et la plage
     * résolue est jugée comme si les deux avaient été données.
     */
    public function test_la_borne_d_un_an_vaut_aussi_avec_une_seule_borne(): void
    {
        $this->apiActingAsRole('agency_admin');

        $this->apiGet('/api/activity-logs/export?format=csv&filter[date_from]=2000-01-01')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['filter.date_from']);
        $this->apiGet('/api/activity-logs/export?format=csv&filter[date_to]=2099-01-01')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['filter.date_to']);

        // Témoin : une seule borne, dans l'année → l'export est servi.
        $this->apiGet('/api/activity-logs/export?format=csv&filter[date_from]='.now()->subDays(200)->toDateString())
            ->assertOk();
    }

    // ─── AC6 — async for > 5000 rows ──────────────────────────────────────────

    public function test_large_export_dispatches_job_and_returns_202(): void
    {
        Queue::fake();

        $agency = Agency::factory()->create();
        $admin = $this->apiActingAsRole('agency_admin', ['agency' => $agency]);

        // Seed 5001 activity log rows for this user so count > 5000.
        $rows = [];
        $nowTs = now()->toDateTimeString();
        for ($i = 0; $i < 5001; $i++) {
            $rows[] = [
                'log_name' => 'default',
                'description' => 'created',
                'event' => 'created',
                'subject_type' => User::class,
                'subject_id' => $admin->id,
                'causer_type' => User::class,
                'causer_id' => $admin->id,
                'properties' => '{}',
                // TCK-601 — insertion brute : le rattachement que le modèle aurait résolu.
                'agency_id' => $agency->id,
                'created_at' => $nowTs,
                'updated_at' => $nowTs,
            ];
        }
        Activity::insert($rows);

        $response = $this->apiGet('/api/activity-logs/export?format=csv');
        $response->assertStatus(202);

        Queue::assertPushed(ExportActivityLogJob::class);
    }

    // ─── AC7 — export action itself is logged ─────────────────────────────────

    public function test_export_action_creates_activity_log_entry(): void
    {
        $agency = Agency::factory()->create();
        $admin = $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $this->makeLog($admin);

        $before = Activity::where('event', 'exported')->count();

        $this->apiGet('/api/activity-logs/export?format=csv')->assertOk();

        $after = Activity::where('event', 'exported')->count();
        $this->assertGreaterThan($before, $after, 'Export action should create an ActivityLog entry with event=exported');

        $exportLog = Activity::where('event', 'exported')->latest()->first();
        $this->assertNotNull($exportLog);
        $this->assertSame($admin->id, $exportLog->causer_id);
        $this->assertArrayHasKey('format', $exportLog->properties->toArray());
        $this->assertArrayHasKey('count', $exportLog->properties->toArray());
    }

    // ─── AC8 — CSV correctly escaped ──────────────────────────────────────────

    public function test_csv_correctly_escapes_special_chars(): void
    {
        $agency = Agency::factory()->create();
        $admin = $this->apiActingAsRole('agency_admin', ['agency' => $agency]);

        // Create a log with a description containing commas and quotes.
        Activity::create([
            'log_name' => 'default',
            'description' => 'Value with, comma and "quotes"',
            'event' => 'created',
            'subject_type' => Agency::class,
            'subject_id' => $agency->id,
            'causer_type' => User::class,
            'causer_id' => $admin->id,
        ]);

        $body = $this->apiGet('/api/activity-logs/export?format=csv')
            ->assertOk()
            ->streamedContent();

        // fputcsv wraps fields containing commas/quotes in double quotes and escapes inner quotes.
        $this->assertStringContainsString('"Value with, comma and ""quotes"""', $body);
    }

    // ─── format validation ─────────────────────────────────────────────────────

    public function test_invalid_format_returns_422(): void
    {
        $this->apiActingAsRole('agency_admin');
        $this->apiGet('/api/activity-logs/export?format=pdf')->assertUnprocessable();
    }

    public function test_missing_format_returns_422(): void
    {
        $this->apiActingAsRole('agency_admin');
        $this->apiGet('/api/activity-logs/export')->assertUnprocessable();
    }

    // ─── TCK-3090 (ADR-0144) — hors console, le super-admin ne lit le journal d'aucune agence ───

    /** La vue de toutes les agences est celle de la console (`/api/admin/audit`), plus celle de cette route. */
    public function test_super_admin_does_not_export_the_logs_of_an_agency_outside_the_console(): void
    {
        $agencyA = Agency::factory()->create();
        $this->makeLog(User::factory()->create(), 'created', $agencyA);

        $this->apiActingAsRole('super_admin');

        $this->apiGet('/api/activity-logs/export?format=csv')->assertForbidden();
    }

    // ─── TCK-692 — l'avant/après d'une modification, expurgé ───────────────────

    /**
     * activitylog v5 range les champs modifiés dans `attribute_changes`, et `properties` reste
     * vide : l'export lisait `properties` seul et rendait `properties_diff` vide pour toute
     * modification d'un modèle (P19.03).
     */
    public function test_l_export_d_une_modification_porte_l_avant_et_l_apres_expurges(): void
    {
        $sujet = User::factory()->create([
            'first_name' => 'Avant',
            'email' => 'avant.tck692@exemple.sn',
            'phone' => '+221770000692',
        ]);
        $sujet->update([
            'first_name' => 'Apres',
            'email' => 'apres.tck692@exemple.sn',
            'phone' => '+221770000693',
        ]);

        // ADR-0144 — l'export est lu par l'admin d'une agence : les lignes du sujet lui sont rattachées.
        $agency = Agency::factory()->create();
        Activity::query()->where('subject_type', $sujet->getMorphClass())->where('subject_id', $sujet->id)
            ->update(['agency_id' => $agency->id]);
        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);

        $body = $this->apiGet('/api/activity-logs/export?format=csv')
            ->assertOk()
            ->streamedContent();

        $lignes = array_map('str_getcsv', preg_split('/\R/', trim(substr($body, 3))));
        $entete = array_shift($lignes);
        $ligne = collect($lignes)
            ->map(fn (array $valeurs) => array_combine($entete, $valeurs))
            ->first(fn (array $l) => $l['event'] === 'updated' && (int) $l['subject_id'] === $sujet->id);

        $this->assertNotNull($ligne, 'La modification du sujet manque à l\'export.');
        $diff = json_decode($ligne['properties_diff'], true);
        $this->assertSame('Apres', $diff['attributes']['first_name'] ?? null);
        $this->assertSame('Avant', $diff['old']['first_name'] ?? null);
        $this->assertSame(PropertyRedactor::REDACTED, $diff['attributes']['email'] ?? null);
        $this->assertSame(PropertyRedactor::REDACTED, $diff['old']['phone'] ?? null);
        foreach (['avant.tck692', 'apres.tck692', '770000692', '770000693'] as $temoin) {
            $this->assertStringNotContainsString($temoin, $body);
        }
    }

    // ─── TCK-1364 (P84.01) — le NINEA d'une agence est une mention légale publique ──────────

    /** @return array<string, string> la ligne `updated` de l'export pour ce sujet (sa création en a une autre). */
    private function ligneExportee(string $subjectType, int $subjectId): array
    {
        $body = $this->apiGet('/api/activity-logs/export?format=csv')->assertOk()->streamedContent();
        $lignes = array_map('str_getcsv', preg_split('/\R/', trim(substr($body, 3))));
        $entete = array_shift($lignes);
        $ligne = collect($lignes)
            ->map(fn (array $valeurs) => array_combine($entete, $valeurs))
            ->first(fn (array $l) => $l['event'] === 'updated'
                && $l['subject_type'] === class_basename($subjectType)
                && (int) $l['subject_id'] === $subjectId);
        $this->assertNotNull($ligne, "La ligne {$subjectType}#{$subjectId} manque à l'export.");

        return $ligne;
    }

    /**
     * ADR-0044, amendement du 2026-10-22 : la clé `ninea` d'une ligne dont le sujet est une agence
     * sort en clair ; toute autre clé d'identifiant de la même ligne (`rib`) reste expurgée.
     */
    public function test_le_ninea_d_une_agence_sort_en_clair_a_cote_d_un_rib_expurge(): void
    {
        $agency = Agency::factory()->create();
        $causer = User::factory()->create();
        Activity::create([
            'log_name' => 'default',
            'description' => 'updated',
            'event' => 'updated',
            'subject_type' => Agency::class,
            'subject_id' => $agency->id,
            'causer_type' => User::class,
            'causer_id' => $causer->id,
            'attribute_changes' => [
                'attributes' => ['ninea' => '0012345672G3', 'rib' => 'SN012-RIB-NOUVEAU'],
                'old' => ['ninea' => '0099999992G3', 'rib' => 'SN012-RIB-ANCIEN'],
            ],
        ]);
        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);

        $diff = json_decode($this->ligneExportee(Agency::class, $agency->id)['properties_diff'], true);

        $this->assertSame('0012345672G3', $diff['attributes']['ninea'] ?? null);
        $this->assertSame('0099999992G3', $diff['old']['ninea'] ?? null);
        $this->assertSame(PropertyRedactor::REDACTED, $diff['attributes']['rib'] ?? null);
        $this->assertSame(PropertyRedactor::REDACTED, $diff['old']['rib'] ?? null);
    }

    public function test_le_ninea_d_un_autre_sujet_reste_expurge(): void
    {
        $agency = Agency::factory()->create();
        $causer = User::factory()->create();
        Activity::create([
            'agency_id' => $agency->id,
            'log_name' => 'default',
            'description' => 'updated',
            'event' => 'updated',
            'subject_type' => User::class,
            'subject_id' => $causer->id,
            'causer_type' => User::class,
            'causer_id' => $causer->id,
            'attribute_changes' => ['attributes' => ['ninea' => '0012345672G3'], 'old' => ['ninea' => null]],
        ]);
        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);

        $diff = json_decode($this->ligneExportee(User::class, $causer->id)['properties_diff'], true);

        $this->assertSame(PropertyRedactor::REDACTED, $diff['attributes']['ninea'] ?? null);
    }
}
