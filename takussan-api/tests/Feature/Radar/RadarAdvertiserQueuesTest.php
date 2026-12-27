<?php

namespace Tests\Feature\Radar;

use App\Ai\Agents\RadarConsentMessage;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\RadarConsentProof;
use App\Models\Enums\RadarListingStage;
use App\Models\Enums\RadarVerificationStatus;
use App\Models\RadarAdvertiser;
use App\Models\RadarConsent;
use App\Models\RadarListing;
use App\Models\RadarOutreach;
use App\Models\User;
use App\Services\Admin\ConsoleHome\Queues\RadarFollowUpsQueue;
use App\Services\Radar\RadarAdvertiserQueues;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3060 (décision 1a) — LES files du démarchage ({@see RadarAdvertiserQueues}) : chaque file sur un jeu connu,
 * l'exclusivité de `replied` sur `awaiting` / `follow_up`, et un seul chiffre partout — liste, `queue-counts`, tableau de
 * bord, accueil.
 */
class RadarAdvertiserQueuesTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    private User $support;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-03 10:00:00');
        $this->support = $this->agirEnOperateur(PlatformProfileLevel::Support);
    }

    /** Un annonceur à qui un message a été envoyé il y a `$jours` jours, sur une annonce `contacted`. */
    private function contacte(float $jours, array $annonceur = []): RadarOutreach
    {
        $a = RadarAdvertiser::factory()->create($annonceur);
        $listing = RadarListing::factory()->reviewed()->create(['stage' => RadarListingStage::Contacted, 'radar_advertiser_id' => $a->id]);

        return RadarOutreach::factory()->withListings($listing)->create([
            'radar_advertiser_id' => $a->id,
            'sent_at' => now()->subMinutes((int) round($jours * 1440)),
        ]);
    }

    private function reponseApi(RadarOutreach $message, string $texte = 'Oui c\'est d\'accord', ?string $recue = null): RadarConsent
    {
        $reponse = RadarConsent::query()->create([
            'radar_outreach_id' => $message->id, 'radar_advertiser_id' => $message->radar_advertiser_id,
            'proof' => RadarConsentProof::ProviderMessage, 'provider_message_id' => 'wamid.'.fake()->unique()->numerify('######'),
            'transcript' => 'Annonceur : '.$texte, 'verification_status' => RadarVerificationStatus::Pending,
        ]);
        if ($recue !== null) {
            $reponse->forceFill(['created_at' => $recue])->save();
        }

        return $reponse;
    }

    /** Un accord confirmé sur un message composé à `$compose`, annonces `consented` (avec ou sans motif). */
    private function accorde(string $compose, ?string $motif = null, array $annonceur = []): RadarAdvertiser
    {
        $a = RadarAdvertiser::factory()->create($annonceur);
        $listing = RadarListing::factory()->reviewed()->create(['stage' => RadarListingStage::Consented, 'stage_reason' => $motif, 'radar_advertiser_id' => $a->id]);
        $message = RadarOutreach::factory()->withListings($listing)->create(['radar_advertiser_id' => $a->id, 'sent_at' => $compose, 'outcome' => 'consented']);
        $message->forceFill(['created_at' => $compose])->save();
        RadarConsent::factory()->confirmed($this->support)->create(['radar_outreach_id' => $message->id]);

        return $a;
    }

    /** @return list<int> */
    private function file(string $file, string $extra = ''): array
    {
        return array_column($this->getJson("/api/admin/radar/advertisers?filter[queue]={$file}{$extra}")->assertOk()->json('data'), 'id');
    }

    private function total(string $file): int
    {
        return (int) $this->getJson("/api/admin/radar/advertisers?filter[queue]={$file}")->assertOk()->json('meta.total');
    }

    /** @return array<string, int> */
    private function comptes(): array
    {
        return $this->getJson('/api/admin/radar/advertisers/queue-counts')->assertOk()->json('data');
    }

    public function test_ac1_une_reponse_recue_se_voit_le_jour_meme(): void
    {
        $message = $this->contacte(1);
        $this->reponseApi($message);
        $id = $message->radar_advertiser_id;

        $this->assertSame([$id], $this->file('replied'));
        $this->assertNotContains($id, $this->file('awaiting'));
        $this->assertSame(1, $this->comptes()['replied']);
        $this->getJson('/api/admin/radar/dashboard')->assertOk()->assertJsonPath('data.replies_to_read', 1);

        $file = collect($this->getJson('/api/admin/console/home')->assertOk()->json('data.queues'))->firstWhere('key', 'radar_replies');
        $this->assertSame(1, $file['count']);
        $this->assertSame('high', $file['urgency']);
    }

    public function test_ac2_une_issue_posee_sort_la_reponse_et_un_annonceur_sans_reponse_reste_a_relancer(): void
    {
        $repondu = $this->contacte(1);
        $this->reponseApi($repondu);
        $silencieux = $this->contacte(5);

        $repondu->forceFill(['outcome' => 'question', 'outcome_at' => now()])->save();
        // TCK-3191 — l'issue tranche les réponses déjà reçues ; la file les juge sur elles-mêmes.
        $repondu->settleReplies(User::factory()->create());

        $this->assertSame([], $this->file('replied'));
        $this->assertSame([$silencieux->radar_advertiser_id], $this->file('follow_up'));
    }

    public function test_ac2b_un_seul_chiffre_pour_a_relancer_quand_l_annonceur_a_repondu_apres_l_echeance(): void
    {
        $message = $this->contacte(5);
        $this->reponseApi($message);

        $this->assertSame([$message->radar_advertiser_id], $this->file('replied'));
        $this->assertSame([], $this->file('follow_up'));

        $home = collect($this->getJson('/api/admin/console/home')->assertOk()->json('data.queues'))->firstWhere('key', 'radar_follow_ups');
        $this->assertSame(
            [0, 0, 0, 0],
            [
                $this->getJson('/api/admin/radar/dashboard')->json('data.follow_ups_due'),
                $this->comptes()['follow_up'],
                $home['count'],
                $this->total('follow_up'),
            ],
        );
        $this->assertSame(0, app(RadarFollowUpsQueue::class)->measure($this->support, now())->count);
    }

    public function test_ac3_une_reponse_deposee_a_la_main_est_a_lire_sans_bloquer_la_preparation(): void
    {
        $message = $this->contacte(1);
        RadarConsent::factory()->create(['radar_outreach_id' => $message->id]);
        $id = $message->radar_advertiser_id;

        $this->assertSame([$id], $this->file('replied'));

        // Le verrou d'ADR-0081 ne regarde que les réponses reçues par l'API : préparer un message reste permis.
        RadarConsentMessage::fake();
        $autre = RadarListing::factory()->reviewed()->create(['radar_advertiser_id' => $id]);
        $this->postJson("/api/admin/radar/advertisers/{$id}/claim")->assertOk();
        $reponse = $this->postJson("/api/admin/radar/advertisers/{$id}/outreaches", ['listing_ids' => [$autre->id], 'locale' => 'fr']);
        $this->assertNotSame('radar.outreach.reply_pending', $reponse->json('code'));
        $reponse->assertSuccessful();
    }

    public function test_ac4_accord_recu_echeance_du_lien_et_ce_qui_n_y_entre_pas(): void
    {
        // Le message est composé le 20/11, l'accord confirmé le 03/12 : le lien court depuis la COMPOSITION (ClaimLinks).
        $accord = $this->accorde('2026-11-20 08:00:00');
        $laisse = $this->accorde('2026-11-20 08:00:00', 'radar.publish.no_photo');
        $stop = $this->accorde('2026-11-20 08:00:00', null, ['do_not_contact_at' => now()]);

        $ligne = $this->getJson('/api/admin/radar/advertisers?filter[queue]=consented')->assertOk()->json('data');
        $this->assertSame([$accord->id], array_column($ligne, 'id'));
        $this->assertSame('2026-12-20T08:00:00+00:00', $ligne[0]['consent']['claim_expires_at']);
        $this->assertSame('2026-12-03T10:00:00+00:00', $ligne[0]['consent']['confirmed_at']);
        $this->assertSame(1, $ligne[0]['consent']['consented_count']);
        $this->assertArrayNotHasKey('reply', $ligne[0]);

        $this->assertSame([$laisse->id], $this->file('left_to_operator'));
        $this->assertNotContains($stop->id, [...$this->file('consented'), ...$this->file('left_to_operator')]);
        $this->getJson('/api/admin/radar/dashboard')->assertJsonPath('data.consented_awaiting_claim', 1);
    }

    public function test_consented_trie_l_echeance_la_plus_proche_d_abord_et_replied_la_reponse_la_plus_ancienne(): void
    {
        $tard = $this->accorde('2026-11-25 08:00:00');
        $tot = $this->accorde('2026-11-10 08:00:00');
        $this->assertSame([$tot->id, $tard->id], $this->file('consented'));

        $recente = $this->contacte(2);
        $this->reponseApi($recente, recue: '2026-12-03 09:00:00');
        $ancienne = $this->contacte(2);
        $this->reponseApi($ancienne, recue: '2026-12-02 09:00:00');
        $this->assertSame([$ancienne->radar_advertiser_id, $recente->radar_advertiser_id], $this->file('replied'));
    }

    public function test_ac5_chaque_compte_egale_le_total_de_sa_file(): void
    {
        $this->reponseApi($this->contacte(1));                                    // replied
        RadarListing::factory()->reviewed()->create(['radar_advertiser_id' => RadarAdvertiser::factory()->create()->id]); // to_contact
        $this->contacte(5);                                                        // follow_up
        $this->accorde('2026-11-20 08:00:00');                                     // consented
        $this->accorde('2026-11-20 08:00:00', 'radar.publish.no_photo');           // left_to_operator
        $this->contacte(1);                                                        // awaiting

        $comptes = $this->comptes();
        $this->assertSame(RadarAdvertiserQueues::QUEUES, array_keys($comptes));
        foreach (RadarAdvertiserQueues::QUEUES as $file) {
            $this->assertSame(1, $comptes[$file], $file);
            $this->assertSame($this->total($file), $comptes[$file], $file);
        }
    }

    public function test_les_colonnes_de_file_et_la_recherche_combinee(): void
    {
        $message = $this->contacte(1, ['display_name' => 'Awa Diop']);
        $this->reponseApi($message, str_repeat('Oui ', 60));
        $this->reponseApi($this->contacte(1, ['display_name' => 'Moussa']));

        $ligne = $this->getJson('/api/admin/radar/advertisers?filter[queue]=replied&filter[search]=awa')->assertOk()->json('data');
        $this->assertSame([$message->radar_advertiser_id], array_column($ligne, 'id'));
        $this->assertSame(140, mb_strlen($ligne[0]['reply']['excerpt']));
        $this->assertStringStartsWith('Oui', $ligne[0]['reply']['excerpt']);
        $this->assertSame('provider_message', $ligne[0]['reply']['proof']);
        $this->assertNull($ligne[0]['reply']['ai_verdict']);
        $this->assertArrayNotHasKey('consent', $ligne[0]);
        $this->assertArrayNotHasKey('oldest_reviewed_at', $ligne[0]);

        $relue = RadarListing::factory()->reviewed()->create(['radar_advertiser_id' => RadarAdvertiser::factory()->create()->id]);
        $relue->forceFill(['created_at' => '2026-11-01 08:00:00'])->save();
        $ligne = $this->getJson('/api/admin/radar/advertisers?filter[queue]=to_contact')->assertOk()->json('data');
        $this->assertSame('2026-11-01T08:00:00+00:00', $ligne[0]['oldest_reviewed_at']);
        $this->assertArrayNotHasKey('reply', $ligne[0]);
    }

    public function test_une_reponse_purgee_n_a_plus_d_extrait(): void
    {
        $reponse = $this->reponseApi($this->contacte(1));
        $reponse->forceFill(['transcript' => null, 'ai_verdict' => null, 'purged_at' => now()])->save();

        $this->assertNull($this->getJson('/api/admin/radar/advertisers?filter[queue]=replied')->json('data.0.reply.excerpt'));
    }

    public function test_ac9_la_file_replied_a_un_nombre_de_requetes_constant(): void
    {
        $mesurer = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->getJson('/api/admin/radar/advertisers?filter[queue]=replied&per_page=25')->assertOk();
            $n = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $n;
        };

        for ($i = 0; $i < 2; $i++) {
            $this->reponseApi($this->contacte(1));
        }
        $deux = $mesurer();
        for ($i = 0; $i < 23; $i++) {
            $this->reponseApi($this->contacte(1));
        }
        $this->assertSame(25, $this->total('replied'));
        $this->assertSame($deux, $mesurer());
    }

    /**
     * TCK-3061 (clôture) — la carte « Réponses à lire » nomme l'annonce du message et qui a déposé les captures : la
     * première annonce non purgée (plus petit identifiant), son titre et son quartier lus ; `deposited_by` nul pour une
     * réponse reçue par l'API.
     */
    public function test_la_reponse_porte_l_annonce_du_message_et_le_deposant(): void
    {
        $recue = $this->contacte(1, ['display_name' => 'Moussa']);
        $this->reponseApi($recue);
        $a = RadarAdvertiser::factory()->create(['display_name' => 'Aïssatou']);
        $premiere = RadarListing::factory()->extracted(['title' => ['value' => 'Appartement 2 chambres'], 'neighborhood' => ['value' => 'Liberté 5']])
            ->create(['stage' => RadarListingStage::Contacted, 'radar_advertiser_id' => $a->id]);
        $seconde = RadarListing::factory()->reviewed()->create(['stage' => RadarListingStage::Contacted, 'radar_advertiser_id' => $a->id]);
        $message = RadarOutreach::factory()->withListings($seconde, $premiere)->create(['radar_advertiser_id' => $a->id, 'sent_at' => now()->subDay()]);
        $deposant = User::factory()->create(['first_name' => 'Pape', 'last_name' => 'Ndiaye']);
        RadarConsent::factory()->create(['radar_outreach_id' => $message->id, 'deposited_by_id' => $deposant->id]);

        $lignes = collect($this->getJson('/api/admin/radar/advertisers?filter[queue]=replied')->assertOk()->json('data'))->keyBy('id');

        $captures = $lignes[$a->id]['reply'];
        $this->assertSame('screenshot', $captures['proof']);
        $this->assertSame(['id' => $deposant->id, 'name' => 'Pape Ndiaye'], $captures['deposited_by']);
        $this->assertSame(['id' => $premiere->id, 'title' => 'Appartement 2 chambres', 'neighborhood' => 'Liberté 5'], $captures['listing']);

        $api = $lignes[$recue->radar_advertiser_id]['reply'];
        $this->assertNull($api['deposited_by']);
        $this->assertSame('Appartement 3 chambres à Mermoz', $api['listing']['title']);
    }

    /** TCK-3061 (clôture) — le déposant et l'annonce se chargent groupés : 2 lignes et 25 lignes, même nombre de requêtes. */
    public function test_le_deposant_et_l_annonce_ne_font_pas_de_n_plus_1(): void
    {
        $deposer = function (): void {
            $message = $this->contacte(1);
            RadarConsent::factory()->create(['radar_outreach_id' => $message->id, 'deposited_by_id' => User::factory()->create()->id]);
        };
        $mesurer = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $data = $this->getJson('/api/admin/radar/advertisers?filter[queue]=replied&per_page=25')->assertOk()->json('data');
            $n = count(DB::getQueryLog());
            DB::disableQueryLog();
            foreach ($data as $ligne) {
                $this->assertNotNull($ligne['reply']['deposited_by']);
                $this->assertNotNull($ligne['reply']['listing']);
            }

            return $n;
        };

        $deposer();
        $deposer();
        $deux = $mesurer();
        for ($i = 0; $i < 23; $i++) {
            $deposer();
        }
        $this->assertSame(25, $this->total('replied'));
        $this->assertSame($deux, $mesurer());
    }
}
