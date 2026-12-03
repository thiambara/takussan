<?php

namespace Tests\Feature\Radar;

use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\RadarListingStage;
use App\Models\RadarAdvertiser;
use App\Models\RadarConsent;
use App\Models\RadarListing;
use App\Models\RadarOutreach;
use App\Services\Admin\ConsoleHome\Queues\RadarClaimsExpiringQueue;
use App\Services\Admin\ConsoleHome\Queues\RadarToReviewQueue;
use App\Services\Radar\RadarPublisher;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\FixturesDePublicationRadar;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3060 (décisions 3a, 7a) — la fiche d'un annonceur : son état calculé (une ligne par état, par niveau), la préparation
 * résumée de la publication (sans rien du compte à créer, même règle que l'aperçu), et la ligne de l'accueil des liens de
 * réclamation qui expirent, réservée au niveau qui publie.
 */
class RadarAdvertiserStateTest extends TestCase
{
    use FixturesDePublicationRadar;
    use OperateursPlateforme;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-03 10:00:00');
    }

    /** @return array<string, mixed> */
    private function etat(RadarAdvertiser $annonceur): array
    {
        return $this->getJson("/api/admin/radar/advertisers/{$annonceur->id}")->assertOk()->json('data.state');
    }

    private function message(RadarAdvertiser $a, float $jours, RadarListingStage $etape = RadarListingStage::Contacted): RadarOutreach
    {
        $listing = RadarListing::factory()->reviewed()->create(['stage' => $etape, 'radar_advertiser_id' => $a->id]);

        return RadarOutreach::factory()->withListings($listing)->create([
            'radar_advertiser_id' => $a->id, 'sent_at' => now()->subMinutes((int) round($jours * 1440)),
        ]);
    }

    /** @return array<string, array{0: PlatformProfileLevel, 1: string|null}> */
    public static function niveaux(): array
    {
        return [
            'super_admin publie' => [PlatformProfileLevel::SuperAdmin, 'publish'],
            'support relance la réclamation' => [PlatformProfileLevel::Support, 'remind_claim'],
        ];
    }

    #[DataProvider('niveaux')]
    public function test_ac6_un_accord_recu_publie_au_super_admin_et_se_relance_au_support(PlatformProfileLevel $niveau, string $geste): void
    {
        $this->installerLaPublication($niveau);
        $this->annonceConsentie();
        $this->message->forceFill(['created_at' => '2026-11-20 08:00:00'])->save();

        $etat = $this->etat($this->annonceur);

        $this->assertSame('consented', $etat['key']);
        $this->assertSame($geste, $etat['next_action']);
        $this->assertSame('consented', $etat['queue']);
        $this->assertSame('2026-12-20T08:00:00+00:00', $etat['claim_expires_at']);
        $this->assertSame('2026-12-03T10:00:00+00:00', $etat['since']);
    }

    public function test_une_ligne_par_etat_dans_l_ordre_de_la_regle(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);

        $inactif = RadarAdvertiser::factory()->create();
        $this->assertSame(['idle', null, null], $this->resume($inactif));

        $aContacter = RadarAdvertiser::factory()->create();
        RadarListing::factory()->reviewed()->create(['radar_advertiser_id' => $aContacter->id]);
        $this->assertSame(['to_contact', 'prepare_message', 'to_contact'], $this->resume($aContacter));

        $laisse = RadarAdvertiser::factory()->create();
        RadarListing::factory()->reviewed()->create(['radar_advertiser_id' => $laisse->id, 'stage' => RadarListingStage::Consented, 'stage_reason' => 'radar.publish.no_photo']);
        $this->assertSame(['left_to_operator', null, 'left_to_operator'], $this->resume($laisse));

        $attend = RadarAdvertiser::factory()->create();
        $envoye = $this->message($attend, 1);
        $this->assertSame(['awaiting', null, 'awaiting'], $this->resume($attend));
        $this->assertSame($envoye->sent_at->utc()->format(DATE_ATOM), $this->etat($attend)['since']);

        $aRelancer = RadarAdvertiser::factory()->create();
        $this->message($aRelancer, 5);
        $this->assertSame(['follow_up_due', 'follow_up', 'follow_up'], $this->resume($aRelancer));
        $this->assertSame('2026-12-01T10:00:00+00:00', $this->etat($aRelancer)['since']);

        // Une réponse à lire l'emporte sur la relance due.
        RadarConsent::factory()->create(['radar_outreach_id' => $aRelancer->outreaches()->first()->id]);
        $this->assertSame(['reply_to_read', 'decide_reply', 'replied'], $this->resume($aRelancer));

        // Un STOP l'emporte sur tout.
        $aRelancer->forceFill(['do_not_contact_at' => now()])->save();
        $this->assertSame(['do_not_contact', null, null], $this->resume($aRelancer));
    }

    public function test_une_annonce_laissee_se_publie_au_super_admin(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $laisse = RadarAdvertiser::factory()->create();
        RadarListing::factory()->reviewed()->create(['radar_advertiser_id' => $laisse->id, 'stage' => RadarListingStage::Consented, 'stage_reason' => 'radar.publish.no_photo']);

        $this->assertSame(['left_to_operator', 'publish', 'left_to_operator'], $this->resume($laisse));
    }

    /** @return array{0: string, 1: string|null, 2: string|null} */
    private function resume(RadarAdvertiser $a): array
    {
        $etat = $this->etat($a);

        return [$etat['key'], $etat['next_action'], $etat['queue']];
    }

    public function test_ac7_la_preparation_au_support_sans_rien_du_compte_a_creer(): void
    {
        $this->installerLaPublication(PlatformProfileLevel::Support);
        $prete = $this->annonceConsentie();
        $sansPhoto = $this->annonceConsentie(photos: 0);

        $fiche = $this->getJson("/api/admin/radar/advertisers/{$this->annonceur->id}")->assertOk();

        $this->assertSame([
            'ready' => 1,
            'total' => 2,
            'listings' => [
                ['id' => $prete->id, 'ready' => true, 'missing' => []],
                ['id' => $sansPhoto->id, 'ready' => false, 'missing' => ['photos']],
            ],
        ], $fiche->json('data.publication_readiness'));
        $this->assertStringNotContainsString('Espace de', $fiche->getContent());
        $this->assertArrayNotHasKey('account', $fiche->json('data.publication_readiness'));
        $this->getJson("/api/admin/radar/advertisers/{$this->annonceur->id}/publication-preview")->assertForbidden();
    }

    public function test_ac7_les_blocages_rendus_egalent_ceux_de_l_apercu(): void
    {
        $this->installerLaPublication();
        $this->annonceConsentie();
        $this->annonceConsentie(photos: 0);
        $this->annonceConsentie(extracted: ['price' => ['value' => null]]);
        $this->annonceConsentie(extracted: ['neighborhood' => ['neighborhood_id' => null]]);

        $apercu = $this->getJson("/api/admin/radar/advertisers/{$this->annonceur->id}/publication-preview")->assertOk()->json('data.listings');
        $resume = $this->getJson("/api/admin/radar/advertisers/{$this->annonceur->id}")->assertOk()->json('data.publication_readiness.listings');

        $this->assertSame(array_column($apercu, 'id'), array_column($resume, 'id'));
        foreach ($apercu as $i => $ligne) {
            $champs = RadarPublisher::missingFields(RadarListing::query()->findOrFail($ligne['id']));
            $this->assertSame(RadarPublisher::missingFamilies($ligne['blocking'], $champs), $resume[$i]['missing']);
        }
        $this->assertSame([[], ['photos'], ['fields'], ['neighborhood']], array_column($resume, 'missing'));
    }

    public function test_ac8_le_viewer_n_a_ni_les_comptes_ni_la_liste_ni_la_fiche(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Viewer);
        $a = RadarAdvertiser::factory()->create();

        foreach (['/api/admin/radar/advertisers/queue-counts', '/api/admin/radar/advertisers?filter[queue]=replied', "/api/admin/radar/advertisers/{$a->id}"] as $url) {
            $this->getJson($url)->assertForbidden()->assertJsonPath('code', 'platform.ability_missing');
        }
    }

    public function test_ac7b_les_liens_qui_expirent_ne_sont_qu_au_super_admin(): void
    {
        $this->installerLaPublication();
        $this->annonceConsentie();
        // Lien émis le 08/11 : il expire le 08/12, dans 5 jours.
        $this->message->forceFill(['created_at' => '2026-11-08 10:00:00'])->save();

        $file = collect($this->getJson('/api/admin/console/home')->assertOk()->json('data.queues'))->firstWhere('key', 'radar_claims_expiring');
        $this->assertSame(1, $file['count']);
        $this->assertSame('deadline', $file['urgency']);
        $this->assertSame('2026-12-08T10:00:00+00:00', $file['due_at']);

        // À 20 jours : rien.
        $this->message->forceFill(['created_at' => '2026-11-23 10:00:00'])->save();
        $this->assertSame(0, app(RadarClaimsExpiringQueue::class)->measure($this->operateur, now())->count);

        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $cles = array_column($this->getJson('/api/admin/console/home')->assertOk()->json('data.queues'), 'key');
        $this->assertNotContains('radar_claims_expiring', $cles);
        $this->assertContains('radar_replies', $cles);
        $this->assertContains('radar_to_review', $cles);
    }

    public function test_les_annonces_a_relire_de_l_accueil(): void
    {
        $support = $this->agirEnOperateur(PlatformProfileLevel::Support);
        $ancienne = RadarListing::factory()->create(['stage' => RadarListingStage::Extracted]);
        $ancienne->forceFill(['created_at' => '2026-11-30 08:00:00'])->save();
        RadarListing::factory()->create(['stage' => RadarListingStage::Extracted]);
        RadarListing::factory()->create(['stage' => RadarListingStage::Captured]);

        $m = app(RadarToReviewQueue::class)->measure($support, now());
        $this->assertSame(2, $m->count);
        $this->assertSame('normal', $m->urgency);
        $this->assertSame('2026-11-30T08:00:00+00:00', $m->oldestAt);
        $this->assertSame($m->count, (int) $this->getJson('/api/admin/radar/listings?filter[stage]=extracted')->assertOk()->json('meta.total'));
    }
}
