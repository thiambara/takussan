<?php

namespace Tests\Feature\Api\Admin;

use App\Jobs\Reporting\GenerateReportExport;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\UserStatus;
use App\Models\ReportExport;
use App\Models\User;
use App\Notifications\ReportExportReadyNotification;
use App\Services\Reporting\PlatformReportingService;
use App\Support\RelativeSignedUrl;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\UrlSigneeDerriereTraefik;
use Tests\TestCase;

/**
 * TCK-1051 (P63.02) — le courriel « export de rapport prêt » mène à une route qui sert le fichier.
 *
 * Avant ce ticket, le lien visait `/api/admin/reports/{report}/exports/{id}/download`, qu'aucune
 * route ne déclarait : le clic rendait 404, et le fichier écrit par le job n'était lu par rien.
 * La route est signée jusqu'à `expires_at`, hors `auth:sanctum` (un client de courriel n'envoie pas
 * le jeton `Bearer`), liée au demandeur et ne sert que l'export `ready` qu'elle désigne.
 */
class ReportExportDownloadTest extends TestCase
{
    use RefreshDatabase;
    use UrlSigneeDerriereTraefik;

    private User $demandeur;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        Notification::fake();
        $this->demandeur = $this->actingAsRole('super_admin');
    }

    /** Un export passé par le job, et l'URL que porte son courriel. */
    private function exportPret(?User $demandeur = null): array
    {
        $export = ReportExport::query()->create([
            'requested_by' => ($demandeur ?? $this->demandeur)->id,
            'report' => 'growth',
            'format' => 'csv',
            'parameters' => ['metric' => 'agencies', 'period' => '3m', 'granularity' => 'month'],
            'status' => 'queued',
            'row_count' => 0,
        ]);

        (new GenerateReportExport($export->id))->handle(app(PlatformReportingService::class));

        $url = null;
        Notification::assertSentTo(
            $demandeur ?? $this->demandeur,
            ReportExportReadyNotification::class,
            function (ReportExportReadyNotification $n, array $channels, object $notifiable) use (&$url, $export) {
                $candidate = $n->toMail($notifiable)->actionUrl;
                if (str_contains($candidate, "/{$export->id}/")) {
                    $url = $candidate;
                }

                return $url !== null;
            },
        );

        return [$export->fresh(), $url];
    }

    /** Le lien s'ouvre depuis une messagerie : aucune session, aucun jeton. */
    private function ouvrir(string $url): TestResponse
    {
        Auth::forgetGuards();

        return $this->get($url);
    }

    public function test_le_lien_du_courriel_vise_une_route_declaree_et_sert_le_fichier_sans_session(): void
    {
        [$export, $url] = $this->exportPret();

        $chemin = ltrim((string) parse_url($url, PHP_URL_PATH), '/');
        $route = collect(Route::getRoutes()->getRoutes())
            ->first(fn ($r) => in_array('GET', $r->methods(), true)
                && preg_match('#^'.preg_replace('#\{[^}]+\}#', '[^/]+', $r->uri()).'$#', $chemin) === 1);
        $this->assertNotNull($route, "Aucune route ne répond à {$chemin}");
        $this->assertNotContains('auth:sanctum', $route->gatherMiddleware());

        $response = $this->ouvrir($url);

        $response->assertOk();
        $this->assertSame(
            Storage::disk('local')->get($export->archive_path),
            $response->streamedContent(),
        );
        $this->assertStringContainsString('growth', (string) $response->headers->get('Content-Disposition'));
    }

    /** TCK-1059 (P73.02) — signé en relatif, le lien ne dépend plus du schéma vu par l'API. */
    public function test_le_lien_du_courriel_reste_valide_hors_des_mandataires(): void
    {
        $this->signerCommeEnProduction();
        [, $url] = $this->exportPret();
        Auth::forgetGuards();

        $this->presenterHorsDesMandataires($url)->assertOk();
    }

    public function test_le_lien_expire_avec_l_export(): void
    {
        [$export, $url] = $this->exportPret();

        $this->travelTo($export->expires_at->copy()->addMinute());

        $this->ouvrir($url)->assertForbidden();
    }

    public function test_un_lien_sans_signature_ou_retouche_est_refuse(): void
    {
        [, $url] = $this->exportPret();
        [$autre] = $this->exportPret();

        $this->ouvrir(strtok($url, '?'))->assertForbidden();
        $this->ouvrir(preg_replace('#/\d+/download#', "/{$autre->id}/download", $url))->assertForbidden();
    }

    public function test_un_lien_signe_pour_un_autre_que_le_demandeur_ne_sert_rien(): void
    {
        [$export] = $this->exportPret();
        $autre = User::factory()->create();

        $url = RelativeSignedUrl::temporary(
            'report-exports.download',
            $export->expires_at,
            ['reportExport' => $export->id, 'user' => $autre->id],
        );

        $this->ouvrir($url)->assertNotFound();
    }

    public function test_seul_un_export_pret_se_sert(): void
    {
        [$export] = $this->exportPret();
        $export->update(['status' => 'failed']);

        $url = RelativeSignedUrl::temporary(
            'report-exports.download',
            now()->addDay(),
            ['reportExport' => $export->id, 'user' => $this->demandeur->id],
        );

        $this->ouvrir($url)->assertNotFound();
    }

    /**
     * P263.07 (TCK-3263) — le lien sert tant que le demandeur est actif et détient encore le geste qui permet l'export
     * (`platform.reports.view`, ouvert à tout niveau d'opérateur).
     */
    #[DataProvider('demandeurs')]
    public function test_le_lien_suit_le_droit_du_demandeur(PlatformProfileLevel $niveau, ?string $apres, int $attendu): void
    {
        $this->demandeur->platformProfile->forceFill(['level' => $niveau])->save();
        [, $url] = $this->exportPret();

        match ($apres) {
            'retiré' => $this->demandeur->platformProfile()->delete(),
            'bloqué' => $this->demandeur->forceFill(['status' => UserStatus::Blocked])->save(),
            null => null,
        };

        $this->ouvrir($url)->assertStatus($attendu);
    }

    /** @return array<string, array{PlatformProfileLevel, ?string, int}> */
    public static function demandeurs(): array
    {
        return [
            'super-admin en poste' => [PlatformProfileLevel::SuperAdmin, null, 200],
            'support en poste' => [PlatformProfileLevel::Support, null, 200],
            'viewer en poste' => [PlatformProfileLevel::Viewer, null, 200],
            'super-admin retiré' => [PlatformProfileLevel::SuperAdmin, 'retiré', 404],
            'viewer retiré' => [PlatformProfileLevel::Viewer, 'retiré', 404],
            'super-admin bloqué' => [PlatformProfileLevel::SuperAdmin, 'bloqué', 404],
        ];
    }
}
