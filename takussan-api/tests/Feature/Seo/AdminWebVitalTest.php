<?php

namespace Tests\Feature\Seo;

use App\Models\Enums\PlatformProfileLevel;
use App\Models\User;
use App\Models\WebVitalSample;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3025 (ADR-0141 § 6) — `GET /api/admin/web-vitals` : le 75ᵉ centile par gabarit × métrique × appareil, sur 7 et
 * 28 jours (AC3), au geste `platform.reports.view` ; et la purge `web-vitals:prune` à 90 jours.
 */
class AdminWebVitalTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    private function mesure(string $template, string $metric, string $device, float $value, int $ilYaJours): void
    {
        WebVitalSample::query()->insert([
            'template' => $template,
            'metric' => $metric,
            'value' => $value,
            'rating' => WebVitalSample::ratingOf($metric, $value),
            'device' => $device,
            'connection' => null,
            'locale' => 'fr',
            'created_at' => now()->subDays($ilYaJours)->subHour(),
        ]);
    }

    /** @return array<string, mixed> */
    private function ligne(array $rows, string $template, string $metric, string $device): array
    {
        $trouvees = array_values(array_filter($rows, fn (array $r) => [$r['template'], $r['metric'], $r['device']] === [$template, $metric, $device]));
        $this->assertCount(1, $trouvees, "{$template}/{$metric}/{$device}");

        return $trouvees[0];
    }

    /**
     * AC3 — un jeu connu. Fiche, LCP, téléphone : 100, 200, 300, 400 dans les 7 jours, 1000 à 8 jours, 2000 à 20 jours,
     * 99 999 à 29 jours (hors fenêtre). Centile CONTINU : 7 j → 325 (le discret rendrait 300, la médiane 250) ;
     * 28 j → 850 (rang 3,75 entre 400 et 1000 ; le discret rendrait 1000).
     */
    public function test_l_agregat_rend_le_75e_centile_exact_d_un_jeu_connu(): void
    {
        foreach ([100, 200, 300, 400] as $v) {
            $this->mesure('property', 'LCP', 'mobile', $v, 1);
        }
        $this->mesure('property', 'LCP', 'mobile', 1000, 8);
        $this->mesure('property', 'LCP', 'mobile', 2000, 20);
        $this->mesure('property', 'LCP', 'mobile', 99999, 29);
        // D'autres groupes, qui ne doivent pas se mêler au premier.
        $this->mesure('property', 'LCP', 'desktop', 5000, 2);
        $this->mesure('home', 'LCP', 'mobile', 3000, 2);
        $this->mesure('property', 'INP', 'mobile', 300, 2);
        $this->mesure('home', 'CLS', 'desktop', 0.3, 10);

        $this->agirEnOperateur(PlatformProfileLevel::Viewer);
        $reponse = $this->getJson('/api/admin/web-vitals')->assertOk();
        $this->assertSame([7, 28], $reponse->json('data.windows'));
        $rows = $reponse->json('data.rows');
        $this->assertCount(5, $rows);

        $fiche = $this->ligne($rows, 'property', 'LCP', 'mobile');
        $this->assertEqualsWithDelta(325.0, $fiche['p75_7d'], 0.0001);
        $this->assertSame(4, $fiche['samples_7d']);
        $this->assertSame('good', $fiche['rating_7d']);
        $this->assertEqualsWithDelta(850.0, $fiche['p75_28d'], 0.0001);
        $this->assertSame(6, $fiche['samples_28d']);

        $bureau = $this->ligne($rows, 'property', 'LCP', 'desktop');
        $this->assertEqualsWithDelta(5000.0, $bureau['p75_28d'], 0.0001);
        $this->assertSame('poor', $bureau['rating_28d']);

        $this->assertSame('needs-improvement', $this->ligne($rows, 'property', 'INP', 'mobile')['rating_7d']);

        // Mesurée à 10 jours seulement : rien dans la fenêtre de 7 jours.
        $cls = $this->ligne($rows, 'home', 'CLS', 'desktop');
        $this->assertNull($cls['p75_7d']);
        $this->assertNull($cls['rating_7d']);
        $this->assertSame(0, $cls['samples_7d']);
        $this->assertEqualsWithDelta(0.3, $cls['p75_28d'], 0.0001);
        $this->assertSame('poor', $cls['rating_28d']);
    }

    public function test_sans_mesure_l_agregat_est_vide(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Viewer);

        $this->getJson('/api/admin/web-vitals')->assertOk()->assertJsonPath('data.rows', []);
    }

    /** Le geste `platform.reports.view` : tout opérateur ; un compte sans profil plateforme est refusé, un anonyme aussi. */
    public function test_la_lecture_exige_le_geste_des_rapports(): void
    {
        $this->getJson('/api/admin/web-vitals')->assertUnauthorized();

        Sanctum::actingAs(User::factory()->create());
        $this->getJson('/api/admin/web-vitals')->assertForbidden();
    }

    public function test_la_purge_supprime_les_mesures_de_plus_de_90_jours(): void
    {
        $this->mesure('home', 'LCP', 'mobile', 1000, 89);
        $this->mesure('home', 'LCP', 'mobile', 2000, 91);
        $this->mesure('home', 'LCP', 'mobile', 3000, 400);

        $this->artisan('web-vitals:prune')->assertSuccessful();

        $this->assertSame([1000.0], WebVitalSample::query()->pluck('value')->all());

        // Idempotente : une seconde exécution ne trouve rien.
        $this->artisan('web-vitals:prune')->assertSuccessful();
        $this->assertSame(1, WebVitalSample::query()->count());
    }
}
