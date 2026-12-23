<?php

namespace Tests\Feature\Audit;

use App\Http\Controllers\Api\Admin\CrossTenantAuditController;
use App\Models\Activity;
use App\Models\Agency;
use App\Services\Privacy\PersonalDataAccessLogger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\ApiTestCase;

/**
 * TCK-601 (AC17) — l'audit de la console s'exporte en CSV par lien signé, avec les filtres de
 * l'index et le préréglage « Gestes sensibles » ; les valeurs expurgées n'y figurent pas, l'export
 * est journalisé, et il est refusé à un admin d'agence.
 */
class CrossTenantAuditExportTest extends ApiTestCase
{
    use RefreshDatabase;

    private function seedLogs(): void
    {
        $agency = Agency::factory()->create();
        activity(PersonalDataAccessLogger::LOG_NAME)->performedOn($agency)->event('personal_data_viewed')->log('temoin-sensible');
        // TCK-1018 (P56.05) — sous `attribute_changes`, la forme qu'écrit un événement de modèle
        // depuis activitylog v5 ; `properties` ne porte plus que ce qu'écrit `withProperties()`.
        activity('Property')->performedOn($agency)->event('updated')
            ->withChanges(['attributes' => ['rib' => 'RIBTEMOIN', 'title' => 'Titre']])
            ->log('temoin-ordinaire');
    }

    private function download(string $url): string
    {
        $response = $this->get($url)->assertOk();

        return $response->streamedContent();
    }

    public function test_l_export_rend_un_lien_signe_qui_respecte_les_filtres(): void
    {
        Storage::fake();
        $this->seedLogs();
        $admin = $this->apiActingAsRole('super_admin');

        $all = $this->apiGet('/api/admin/audit/export')->assertOk()->assertJsonStructure(['data' => ['url', 'expires_at', 'count']]);
        $content = $this->download($all->json('data.url'));
        $this->assertStringContainsString('temoin-sensible', $content);
        $this->assertStringContainsString('temoin-ordinaire', $content);
        $this->assertStringNotContainsString('RIBTEMOIN', $content);
        $this->assertStringContainsString('[REDACTED]', $content);

        $sensitive = $this->apiGet('/api/admin/audit/export?filter[sensitive]=1')->assertOk();
        // La consultation témoin, le premier export et son téléchargement (TCK-613) : l'un et l'autre
        // sont des gestes sensibles.
        $this->assertSame(3, $sensitive->json('data.count'));
        $content = $this->download($sensitive->json('data.url'));
        $this->assertStringContainsString('temoin-sensible', $content);
        $this->assertStringNotContainsString('temoin-ordinaire', $content);

        $byLog = $this->download($this->apiGet('/api/admin/audit/export?filter[log_name]=Property')->json('data.url'));
        $this->assertStringContainsString('temoin-ordinaire', $byLog);
        $this->assertStringNotContainsString('temoin-sensible', $byLog);

        // L'export est lui-même un geste sensible, journalisé.
        $this->assertSame(3, Activity::query()->where('log_name', 'export')->where('event', 'audit_exported')->where('causer_id', $admin->id)->count());
        $this->assertContains('export', CrossTenantAuditController::SENSITIVE_LOG_NAMES);
    }

    public function test_le_lien_falsifie_est_refuse(): void
    {
        Storage::fake();
        $this->seedLogs();
        $this->apiActingAsRole('super_admin');

        $url = $this->apiGet('/api/admin/audit/export')->json('data.url');

        // TCK-1054 — le lien porte le fichier par son nom opaque (`file=`), plus par son chemin.
        $this->assertStringContainsString('file=', $url);
        $this->get(str_replace('file=', 'file=x', $url))->assertForbidden();
    }

    public function test_le_prereglage_filtre_aussi_l_index(): void
    {
        $this->seedLogs();
        $this->apiActingAsRole('super_admin');

        // TCK-3077 — l'index ne rend plus la `description` (le front écrit la phrase) : le témoin se lit par son journal.
        $journaux = collect($this->apiGet('/api/admin/audit?filter[sensitive]=1')->assertOk()->json('data'))->pluck('log_name');

        $this->assertContains(PersonalDataAccessLogger::LOG_NAME, $journaux);
        $this->assertNotContains('Property', $journaux);
    }

    public function test_un_admin_d_agence_est_refuse(): void
    {
        $this->apiActingAsRole('agency_admin');

        $this->apiGet('/api/admin/audit/export')->assertForbidden();
    }

    /** verif-601 m3 — l'export de la console neutralise une cellule qui serait une formule. */
    public function test_l_export_neutralise_les_formules(): void
    {
        Storage::fake();
        activity('Property')->performedOn(Agency::factory()->create())->event('updated')->log('=HYPERLINK("http://p.invalid")');
        $this->apiActingAsRole('super_admin');

        $content = $this->download($this->apiGet('/api/admin/audit/export')->assertOk()->json('data.url'));

        $this->assertStringContainsString("'=HYPERLINK", $content);
        $this->assertDoesNotMatchRegularExpression('/(^|,)"?=HYPERLINK/m', $content);
    }

    /**
     * TCK-1416 (P78.02) — le plafond suit ce que la requête tient. Mesuré après le préchargement de
     * `profileTypes()` : 50 000 lignes demandaient 46,6 s et 217 Mo de surcroît (sous 60 s de
     * `max_execution_time`, mais au bord des 256 Mo de `memory_limit`) ; 25 000 lignes, 22,5 s et
     * 105 Mo. Au-delà, le refus déjà connu de la console.
     */
    public function test_l_export_est_refuse_au_dela_de_25_000_lignes(): void
    {
        $now = now();
        foreach (array_chunk(range(1, 25_001), 1000) as $lot) {
            DB::table('activity_log')->insert(array_map(fn () => [
                'log_name' => 'Property', 'description' => 'temoin', 'event' => 'updated',
                'created_at' => $now, 'updated_at' => $now,
            ], $lot));
        }
        $this->apiActingAsRole('super_admin');

        $this->apiGet('/api/admin/audit/export')
            ->assertStatus(422)
            ->assertJsonPath('code', 'activity_log.export_too_large');
    }
}
