<?php

namespace Tests\Feature\Seo;

use App\Models\WebVitalSample;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Schema;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * TCK-3025 (ADR-0141 § 6) — `POST /api/public/web-vitals` : une mesure de Core Web Vitals d'un visiteur du site
 * public. Listes fermées (AC1), aucun identifiant de visiteur dans la table (AC2), limite dédiée, échantillonnage.
 *
 * Le corps part en FORMULAIRE, comme la balise `sendBeacon` du front (`URLSearchParams`) : `post()`, sans en-tête
 * `Accept` JSON.
 */
class PublicWebVitalTest extends TestCase
{
    use RefreshDatabase;

    private const IP = '203.0.113.77';

    private const AGENT = 'Mozilla/5.0 (Linux; Android 14; SM-A146B) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';

    private const REFERER = 'https://www.takussan.com/fr/properties/villa-almadies-4-chambres?utm_source=whatsapp';

    /** @return array<string, string|float> */
    private function mesure(array $surcharges = []): array
    {
        return $surcharges + [
            'template' => 'property',
            'metric' => 'LCP',
            'value' => '2412.5',
            'rating' => 'good',
            'device' => 'mobile',
            'connection' => '4g',
            'locale' => 'fr',
        ];
    }

    private function envoyer(array $corps): TestResponse
    {
        return $this->withServerVariables(['REMOTE_ADDR' => self::IP])
            ->withHeaders(['User-Agent' => self::AGENT, 'Referer' => self::REFERER])
            ->post('/api/public/web-vitals', $corps);
    }

    public function test_une_mesure_valide_est_gardee_et_rend_204(): void
    {
        $this->envoyer($this->mesure())->assertNoContent();

        $ligne = WebVitalSample::query()->sole();
        $this->assertSame(['property', 'LCP', 2412.5, 'good', 'mobile', '4g', 'fr'], [
            $ligne->template, $ligne->metric, $ligne->value, $ligne->rating, $ligne->device, $ligne->connection, $ligne->locale,
        ]);
        $this->assertNotNull($ligne->created_at);
    }

    public function test_la_connexion_est_facultative(): void
    {
        $corps = $this->mesure();
        unset($corps['connection']);

        $this->envoyer($corps)->assertNoContent();
        $this->assertNull(WebVitalSample::query()->sole()->connection);
    }

    /** @return array<string, array{0: array<string, string>}> */
    public static function horsListe(): array
    {
        return [
            'métrique inconnue' => [['metric' => 'FID']],
            'métrique en minuscules' => [['metric' => 'lcp']],
            'gabarit inconnu' => [['template' => 'search']],
            'gabarit qui porte une URL' => [['template' => '/fr/properties/villa-almadies']],
            'appareil inconnu' => [['device' => 'tablet']],
            'note inconnue' => [['rating' => 'excellent']],
            'connexion libre' => [['connection' => 'wifi']],
            'langue inconnue' => [['locale' => 'de']],
            'valeur négative' => [['value' => '-1']],
            'valeur démesurée' => [['value' => '99999999999']],
            'valeur non numérique' => [['value' => 'vite']],
        ];
    }

    /** AC1 — hors des listes fermées : 422, et rien n'est écrit. */
    #[DataProvider('horsListe')]
    public function test_un_champ_hors_liste_est_refuse_en_422(array $surcharge): void
    {
        $this->envoyer($this->mesure($surcharge))->assertStatus(422);

        $this->assertSame(0, WebVitalSample::query()->count());
    }

    public function test_un_champ_requis_absent_est_refuse_en_422(): void
    {
        foreach (['template', 'metric', 'value', 'rating', 'device', 'locale'] as $champ) {
            $corps = $this->mesure();
            unset($corps[$champ]);
            $this->envoyer($corps)->assertStatus(422);
        }

        $this->assertSame(0, WebVitalSample::query()->count());
    }

    /** AC2 — la table n'a QUE ces colonnes : aucune pour une adresse, un agent, une URL, un compte. */
    public function test_la_table_ne_porte_aucune_colonne_d_identifiant(): void
    {
        $colonnes = Schema::getColumnListing('web_vital_samples');
        sort($colonnes);

        $this->assertSame(
            ['connection', 'created_at', 'device', 'id', 'locale', 'metric', 'rating', 'template', 'value'],
            $colonnes,
        );
    }

    /**
     * AC2 — après un envoi qui porte une adresse, un agent, un `Referer`, des champs en trop et un compte connecté,
     * aucune de ces valeurs n'est en base : ni dans une colonne, ni recopiée dans une autre.
     */
    public function test_ni_ip_ni_agent_ni_url_ne_sont_stockes_apres_un_envoi(): void
    {
        $this->envoyer($this->mesure([
            'url' => self::REFERER,
            'path' => '/fr/properties/villa-almadies-4-chambres',
            'ip' => self::IP,
            'user_agent' => self::AGENT,
            'user_id' => '42',
        ]))->assertNoContent();

        $lignes = DB::table('web_vital_samples')->get()->map(fn (object $l) => (array) $l)->all();
        $this->assertCount(1, $lignes);
        $vidage = json_encode($lignes, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);

        foreach ([self::IP, '203.0.113', 'Mozilla', 'Android', 'takussan.com', '/fr/', 'villa-almadies', 'utm_source'] as $trace) {
            $this->assertStringNotContainsString($trace, (string) $vidage, "« {$trace} » est arrivé en base.");
        }
    }

    public function test_un_taux_d_echantillonnage_nul_ne_garde_rien(): void
    {
        config(['web-vitals.sample_rate' => 0.0]);

        $this->envoyer($this->mesure())->assertNoContent();

        $this->assertSame(0, WebVitalSample::query()->count());
    }

    /** La limite dédiée : 60 par minute et par visiteur, la 61ᵉ refusée ; un autre visiteur garde son seau. */
    public function test_la_limite_dediee_refuse_au_dela_de_soixante_par_minute(): void
    {
        for ($i = 1; $i <= 60; $i++) {
            $this->envoyer($this->mesure())->assertNoContent();
        }

        $this->envoyer($this->mesure())->assertStatus(429);
        $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.9'])
            ->post('/api/public/web-vitals', $this->mesure())
            ->assertNoContent();
    }

    /** Hors du groupe `public-read` : ses balises ne vident pas le budget de lecture du visiteur. */
    public function test_la_route_ne_porte_que_sa_limite_dediee(): void
    {
        $route = Route::getRoutes()->getByName('public.web-vitals.store');
        $this->assertNotNull($route);

        $limites = array_values(array_filter($route->gatherMiddleware(), fn ($m) => is_string($m) && str_starts_with($m, 'throttle')));
        $this->assertSame(['throttle:public-web-vitals'], $limites);
    }
}
