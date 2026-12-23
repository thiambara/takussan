<?php

namespace Tests\Feature\Radar;

use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\RadarListingStage;
use App\Models\RadarListing;
use App\Models\RadarTarget;
use App\Services\Radar\Targets\RadarTargetCriteria;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3064 (AC3, AC7) — l'entonnoir d'une cible, sous `include=funnel` (liste et fiche) : trouvées, relues ou au-delà,
 * contactées ou au-delà, publiées ; une requête pour toute la page.
 */
class RadarTargetFunnelTest extends TestCase
{
    use OperateursPlateforme, RefreshDatabase;

    private int $rang = 0;

    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake();
    }

    private function cible(): RadarTarget
    {
        // Une cible de vente : les annonces de la fabrique (location) ne s'y lient pas d'elles-mêmes.
        $criteres = RadarTargetCriteria::normalize(['contract' => 'sale', 'price_min' => 1000 + $this->rang++]);

        return RadarTarget::query()->create(['name' => 'Cible '.$this->rang, 'origin' => 'operator', 'status' => 'active', 'criteria' => $criteres, 'criteria_signature' => RadarTargetCriteria::signature($criteres)]);
    }

    private function lier(RadarTarget $cible, RadarListingStage ...$etapes): void
    {
        foreach ($etapes as $etape) {
            $annonce = RadarListing::factory()->create(['stage' => $etape]);
            DB::table('radar_listing_target')->insert(['radar_listing_id' => $annonce->id, 'radar_target_id' => $cible->id, 'matched_at' => now()]);
        }
    }

    public function test_l_entonnoir_compte_chaque_etape_atteinte_ou_depassee(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $cible = $this->cible();
        $this->lier($cible, RadarListingStage::Extracted, RadarListingStage::Reviewed, RadarListingStage::Reviewed, RadarListingStage::Contacted, RadarListingStage::Published);
        $vide = $this->cible();

        $attendu = ['found' => 5, 'reviewed' => 4, 'contacted' => 2, 'published' => 1];
        $this->getJson("/api/admin/radar/targets/{$cible->id}?include=funnel")->assertOk()->assertJsonPath('data.funnel', $attendu);
        $liste = collect($this->getJson('/api/admin/radar/targets?include=funnel&fields[radar_targets]=id,name')->assertOk()->json('data'))->keyBy('id');
        $this->assertSame($attendu, $liste[$cible->id]['funnel']);
        $this->assertSame(['found' => 0, 'reviewed' => 0, 'contacted' => 0, 'published' => 0], $liste[$vide->id]['funnel']);

        // Sans `include=funnel`, rien de plus (sparse fieldsets).
        $this->assertArrayNotHasKey('funnel', $this->getJson("/api/admin/radar/targets/{$cible->id}")->json('data'));
    }

    public function test_l_accord_et_les_sorties_du_parcours(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $cible = $this->cible();
        $this->lier($cible, RadarListingStage::Consented, RadarListingStage::Discarded, RadarListingStage::Refused);

        $this->getJson("/api/admin/radar/targets/{$cible->id}?include=funnel")
            ->assertJsonPath('data.funnel', ['found' => 3, 'reviewed' => 1, 'contacted' => 1, 'published' => 0]);
    }

    public function test_requetes_en_nombre_constant_pour_vingt_cibles(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $compter = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->getJson('/api/admin/radar/targets?include=funnel&per_page=50')->assertOk();
            $n = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $n;
        };

        $this->lier($this->cible(), RadarListingStage::Reviewed);
        $une = $compter();
        for ($i = 0; $i < 19; $i++) {
            $this->lier($this->cible(), RadarListingStage::Reviewed, RadarListingStage::Published);
        }
        $this->assertSame($une, $compter(), '20 cibles avec leur entonnoir : autant de requêtes qu\'une.');
    }
}
