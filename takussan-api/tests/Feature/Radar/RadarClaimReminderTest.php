<?php

namespace Tests\Feature\Radar;

use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\RadarConsentProof;
use App\Models\Enums\RadarOutreachChannel;
use App\Models\RadarClaimReminder;
use App\Models\RadarConsent;
use App\Models\RadarOutreach;
use App\Services\Radar\ClaimLinks;
use App\Services\Radar\ConsentMessageComposer;
use App\Services\Radar\RadarClaimReminders;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\FixturesDePublicationRadar;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3063 (ADR-0143) — « Relancer la réclamation » : le texte fixe `reclamation.v1` renvoie le MÊME lien que le message
 * d'accord, avec son échéance, sans la déplacer ; un refus codé par verrou (un cas chacun) ; deux relances au plus à sept
 * jours d'écart ; le geste `platform.radar.operate` ; la relance dans l'historique de la fiche, distincte des messages.
 */
class RadarClaimReminderTest extends TestCase
{
    use FixturesDePublicationRadar;
    use OperateursPlateforme;
    use RefreshDatabase;

    /** Le message d'accord émis le 20 nov. à 08:00 : son lien expire le 20 déc. à 08:00. */
    private const ACCORD = '2026-11-20 08:00:00';

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-11-30 10:00:00');
        config(['app.frontend_url' => 'https://front.exemple.test']);
    }

    /** Un accord confirmé il y a 10 jours, une annonce consentie non publiée, annonceur pris en charge. */
    private function accordRecu(PlatformProfileLevel $niveau = PlatformProfileLevel::Support): void
    {
        $this->installerLaPublication($niveau);
        $this->annonceConsentie(photos: 0);
        $this->message->forceFill(['created_at' => self::ACCORD])->save();
    }

    private function url(): string
    {
        return "/api/admin/radar/advertisers/{$this->annonceur->id}/claim-reminder";
    }

    private function relancer(array $corps = []): TestResponse
    {
        return $this->postJson($this->url(), $corps);
    }

    /** La prise en charge dure 10 minutes : reprise après un saut dans le temps. */
    private function prendre(): void
    {
        $this->postJson("/api/admin/radar/advertisers/{$this->annonceur->id}/claim")->assertOk();
    }

    private function jeton(string $texte): string
    {
        $this->assertSame(1, preg_match('#/claim/('.ClaimLinks::TOKEN_PATTERN.')#', $texte, $m), $texte);

        return $m[1];
    }

    public function test_ac1_le_texte_porte_le_meme_jeton_que_l_accord_et_l_echeance_ne_bouge_pas(): void
    {
        $this->accordRecu();
        $liens = $this->app->make(ClaimLinks::class);
        $avant = $liens->expiresAt($this->message->fresh()->created_at)->toIso8601String();
        $jetonDeLAccord = $liens->token($this->annonceur, $this->message->fresh()->created_at);

        $apercu = $this->getJson($this->url())->assertOk()->json('data');
        $this->assertSame([], $apercu['blocking']);
        $this->assertSame('2026-12-20T08:00:00+00:00', $apercu['claim_expires_at']);
        $this->assertSame($jetonDeLAccord, $this->jeton($apercu['text']));
        $this->assertStringContainsString('20 décembre 2026', $apercu['text']);
        $this->assertStringStartsWith('https://wa.me/221771234567?text=', $apercu['wa_me']);

        $envoi = $this->relancer()->assertCreated()->json('data');

        $ligne = RadarClaimReminder::query()->sole();
        $this->assertSame($apercu['text'], $ligne->message);
        $this->assertSame($jetonDeLAccord, $this->jeton($ligne->message));
        $this->assertSame($this->message->id, $ligne->radar_outreach_id);
        $this->assertSame(RadarOutreachChannel::WhatsappManual, $ligne->channel);
        $this->assertSame($avant, $liens->expiresAt($this->message->fresh()->created_at)->toIso8601String());
        $this->assertSame('2026-12-20T08:00:00+00:00', $envoi['claim_expires_at']);
        $this->assertSame(['sent' => 1, 'max' => 2, 'last_sent_at' => '2026-11-30T10:00:00+00:00', 'next_possible_at' => '2026-12-07T10:00:00+00:00'], $envoi['reminders']);
        $this->assertSame([RadarClaimReminders::TOO_SOON], $envoi['blocking']);
        $this->assertNull($envoi['text']);
    }

    /** ADR-0143 §1 — le message préparé est le texte fixe, mot pour mot : seuls le lien et la date s'y insèrent. */
    public function test_le_message_prepare_est_le_texte_fixe_mot_pour_mot(): void
    {
        $this->accordRecu();
        $texte = $this->getJson($this->url())->assertOk()->json('data.text');

        $gabarit = rtrim((string) file_get_contents(resource_path('radar/clauses/reclamation.v1.fr.md')), "\n");
        $attendu = strtr($gabarit, [
            '{lien_reclamation}' => 'https://front.exemple.test/fr/claim/'.$this->app->make(ClaimLinks::class)->token($this->annonceur, $this->message->fresh()->created_at),
            '{echeance}' => '20 décembre 2026',
        ]);
        $this->assertSame($attendu, $texte);
        // Ni nom, ni numéro, ni partie générée : la relance n'a que le lien et la date de variables.
        $this->assertStringNotContainsString('Awa', $texte);
        $this->assertSame(['lien_reclamation', 'echeance'], (function () use ($gabarit) {
            preg_match_all('/\{([a-z_]+)\}/', $gabarit, $m);

            return $m[1];
        })());
        // Meta refuse un corps qui commence ou finit par une variable (le canal API, ADR-0143 §5).
        foreach (ConsentMessageComposer::LOCALES as $langue) {
            $corps = rtrim((string) file_get_contents(resource_path("radar/clauses/reclamation.v1.{$langue}.md")), "\n");
            $this->assertStringStartsNotWith('{', $corps);
            $this->assertStringEndsNotWith('}', $corps);
        }
    }

    public function test_le_texte_suit_la_langue_du_message_d_accord_donc_le_meme_lien(): void
    {
        $this->accordRecu();
        $this->message->forceFill(['locale' => 'en'])->save();

        $texte = $this->getJson($this->url())->assertOk()->json('data.text');

        $this->assertStringContainsString('https://front.exemple.test/en/claim/', $texte);
        $this->assertStringContainsString('20 December 2026', $texte);
    }

    /**
     * TCK-3187 (P255.03, ADR-0143 amendé) — l'annonce se purge avant l'échéance du lien : c'est cette date que la relance
     * annonce, dans le texte, dans l'aperçu et au gabarit de Meta ; et après elle, plus rien ne se relance.
     */
    public function test_la_relance_annonce_la_purge_quand_elle_precede_l_echeance_du_lien(): void
    {
        $this->accordRecu();
        $this->ouvrirLApi();
        Http::fake(['graph.exemple.test/*' => Http::response(['messages' => [['id' => 'wamid.RAPPEL-1']]])]);
        $this->annonceur->listings()->update(['purge_at' => '2026-12-05 09:00:00']);

        $apercu = $this->getJson($this->url())->assertOk()->json('data');
        $this->assertSame('2026-12-05T09:00:00+00:00', $apercu['claim_expires_at']);
        $this->assertStringContainsString('jusqu\'au 5 décembre 2026', $apercu['text']);

        // La prochaine relance tomberait après la purge : la console, fiche et file, n'en annonce aucune.
        $envoi = $this->relancer(['channel' => 'api'])->assertCreated()->json('data');
        $this->assertNull($envoi['reminders']['next_possible_at']);
        $file = collect($this->getJson('/api/admin/radar/advertisers?filter[queue]=consented')->json('data'))->firstWhere('id', $this->annonceur->id);
        $this->assertSame($envoi['reminders'], $file['claim_reminders']);
        $this->assertSame($apercu['text'], RadarClaimReminder::query()->sole()->message);
        Http::assertSent(fn ($requete) => str_contains((string) json_encode($requete->data(), JSON_UNESCAPED_UNICODE), '5 décembre 2026'));

        // L'échéance passée, avant même le passage de la purge (une fois par jour) : la relance n'a plus de date vraie à donner.
        $this->travelTo('2026-12-08 10:00:00');
        $this->prendre();
        $this->relancer()->assertStatus(410)->assertJsonPath('code', RadarClaimReminders::EXPIRED);
    }

    /** TCK-3187 — plusieurs annonces : la première purge à venir ; une annonce déjà échue ne compte plus, elle n'est plus promise. */
    public function test_avec_plusieurs_annonces_la_relance_annonce_la_premiere_purge_a_venir(): void
    {
        $this->accordRecu();
        foreach (['2026-11-29 09:00:00', '2026-12-10 09:00:00', '2026-12-06 09:00:00'] as $purge) {
            $this->annonceConsentie(['purge_at' => $purge], photos: 0);
        }

        $this->assertSame('2026-12-06T09:00:00+00:00', $this->getJson($this->url())->assertOk()->json('data.claim_expires_at'));
        $this->assertStringContainsString('6 décembre 2026', $this->getJson($this->url())->json('data.text'));
    }

    public function test_ac2_lien_expire(): void
    {
        $this->accordRecu();
        $this->travelTo('2026-12-20 08:00:00');
        $this->prendre();

        $this->relancer()->assertStatus(410)->assertJsonPath('code', RadarClaimReminders::EXPIRED);
        $this->assertSame(0, RadarClaimReminder::query()->count());
    }

    public function test_ac2_troisieme_relance_refusee(): void
    {
        $this->accordRecu();
        $this->relancer()->assertCreated();
        $this->travel(7)->days();
        $this->prendre();
        $this->relancer()->assertCreated();
        $this->travel(7)->days();
        $this->prendre();

        $this->relancer()->assertStatus(422)->assertJsonPath('code', RadarClaimReminders::LIMIT_REACHED);
        $this->assertSame(2, RadarClaimReminder::query()->count());
        $this->assertSame(['sent' => 2, 'max' => 2, 'last_sent_at' => '2026-12-07T10:00:00+00:00', 'next_possible_at' => null], $this->getJson($this->url())->json('data.reminders'));
    }

    public function test_ac2_relance_trois_jours_apres_la_precedente(): void
    {
        $this->accordRecu();
        $this->relancer()->assertCreated();
        $this->travel(3)->days();
        $this->prendre();

        $this->relancer()->assertStatus(422)
            ->assertJsonPath('code', RadarClaimReminders::TOO_SOON);
        $this->assertSame(1, RadarClaimReminder::query()->count());
    }

    public function test_ac2_reponse_api_non_tranchee(): void
    {
        $this->accordRecu();
        // Une réponse reçue par l'API, sur un message de l'annonceur sans issue, que personne n'a tranchée (ADR-0081).
        $autre = RadarOutreach::factory()->sent()->create(['radar_advertiser_id' => $this->annonceur->id]);
        RadarConsent::factory()->create(['radar_outreach_id' => $autre->id, 'proof' => RadarConsentProof::ProviderMessage]);

        $this->assertSame([RadarClaimReminders::REPLY_PENDING], $this->getJson($this->url())->json('data.blocking'));
        $this->relancer()->assertStatus(409)->assertJsonPath('code', RadarClaimReminders::REPLY_PENDING);
        $this->assertSame(0, RadarClaimReminder::query()->count());
    }

    public function test_ac2_stop(): void
    {
        $this->accordRecu();
        $this->annonceur->forceFill(['do_not_contact_at' => now()])->save();

        $this->assertNull($this->getJson($this->url())->json('data.wa_me'));
        $this->relancer()->assertStatus(422)->assertJsonPath('code', 'radar.advertiser.do_not_contact');
        $this->assertSame(0, RadarClaimReminder::query()->count());
    }

    public function test_un_accord_revoque_ne_se_relance_pas(): void
    {
        $this->accordRecu();
        RadarConsent::factory()->confirmed($this->operateur)->create(['radar_outreach_id' => $this->message->id, 'revoked_at' => now()]);

        $this->relancer()->assertStatus(422)->assertJsonPath('code', RadarClaimReminders::REVOKED);
    }

    public function test_sans_annonce_consentie_non_publiee_rien_a_reclamer(): void
    {
        $this->installerLaPublication(PlatformProfileLevel::Support);

        $this->relancer()->assertStatus(422)->assertJsonPath('code', RadarClaimReminders::NOTHING_TO_CLAIM);
    }

    /**
     * TCK-3121 (P255.07) — l'annonceur a réclamé par code (preuve `otp`), la publication n'est pas encore passée : plus rien à
     * réclamer, à l'aperçu comme à l'envoi. La file « Accord reçu » le garde jusqu'à la publication.
     */
    public function test_des_annonces_toutes_deja_reclamees_ne_se_relancent_pas(): void
    {
        $this->accordRecu();
        RadarConsent::factory()->confirmed($this->operateur)->create(['radar_outreach_id' => $this->message->id, 'proof' => RadarConsentProof::Otp]);

        $apercu = $this->getJson($this->url())->assertOk()->json('data');
        $this->assertSame([[RadarClaimReminders::NOTHING_TO_CLAIM], null, null], [$apercu['blocking'], $apercu['text'], $apercu['wa_me']]);
        $this->relancer()->assertStatus(422)->assertJsonPath('code', RadarClaimReminders::NOTHING_TO_CLAIM);
        $this->assertSame(0, RadarClaimReminder::query()->count());
        $this->assertContains($this->annonceur->id, array_column($this->getJson('/api/admin/radar/advertisers?filter[queue]=consented')->json('data'), 'id'));

        // Une annonce de plus, consentie et pas encore réclamée (un autre message) : la relance redevient permise.
        $autre = RadarOutreach::factory()->sent()->create(['radar_advertiser_id' => $this->annonceur->id, 'created_at' => self::ACCORD]);
        RadarConsent::factory()->confirmed($this->operateur)->create(['radar_outreach_id' => $autre->id]);
        $annonce = $this->annonceConsentie(photos: 0, couverte: false);
        $autre->listings()->attach($annonce->id);
        $this->relancer()->assertCreated();
    }

    /** TCK-3121 — une annonce laissée à l'opérateur (avec motif) n'est pas à réclamer : elle ne rouvre pas la relance. */
    public function test_une_annonce_laissee_a_l_operateur_ne_rouvre_pas_la_relance(): void
    {
        $this->accordRecu();
        RadarConsent::factory()->confirmed($this->operateur)->create(['radar_outreach_id' => $this->message->id, 'proof' => RadarConsentProof::Otp]);
        $this->annonceConsentie(['stage_reason' => 'radar.publish.no_photo'], photos: 0, couverte: false);

        $this->relancer()->assertStatus(422)->assertJsonPath('code', RadarClaimReminders::NOTHING_TO_CLAIM);
    }

    public function test_ac2_non_pris_en_charge(): void
    {
        $this->accordRecu();
        $this->deleteJson("/api/admin/radar/advertisers/{$this->annonceur->id}/claim")->assertNoContent();

        $this->relancer()->assertStatus(409)->assertJsonPath('code', RadarClaimReminders::NOT_CLAIMED_BY_YOU);
        $this->assertSame(0, RadarClaimReminder::query()->count());
    }

    /** @return array<string, array{0: PlatformProfileLevel, 1: int}> */
    public static function niveaux(): array
    {
        return [
            'viewer refusé' => [PlatformProfileLevel::Viewer, 403],
            'support permis' => [PlatformProfileLevel::Support, 201],
            'super_admin permis' => [PlatformProfileLevel::SuperAdmin, 201],
        ];
    }

    #[DataProvider('niveaux')]
    public function test_ac3_le_geste_est_platform_radar_operate(PlatformProfileLevel $niveau, int $statut): void
    {
        $this->accordRecu();
        $this->annonceur->forceFill(['claimed_by_id' => null, 'claimed_at' => null, 'claim_expires_at' => null])->save();
        $this->agirEnOperateur($niveau);
        if ($statut !== 403) {
            $this->postJson("/api/admin/radar/advertisers/{$this->annonceur->id}/claim")->assertOk();
        }

        $this->getJson($this->url())->assertStatus($statut === 403 ? 403 : 200);
        $this->relancer()->assertStatus($statut);
    }

    public function test_ac4_la_relance_est_dans_l_historique_de_la_fiche_avec_son_texte_et_sa_version(): void
    {
        $this->accordRecu();
        $this->relancer()->assertCreated();

        $fiche = $this->getJson("/api/admin/radar/advertisers/{$this->annonceur->id}")->assertOk()->json('data');

        $this->assertCount(1, $fiche['claim_reminders']);
        $this->assertSame('reclamation.v1', $fiche['claim_reminders'][0]['version']);
        $this->assertSame(RadarClaimReminder::query()->sole()->message, $fiche['claim_reminders'][0]['message']);
        $this->assertSame($this->message->id, $fiche['claim_reminders'][0]['outreach_id']);
        $this->assertSame('whatsapp_manual', $fiche['claim_reminders'][0]['channel']);
        // Un type d'envoi distinct : la relance n'est pas un message de démarchage de plus.
        $this->assertCount(1, $fiche['outreaches']);
    }

    public function test_la_file_accord_recu_porte_les_relances_de_l_accord(): void
    {
        $this->accordRecu();
        $ligne = fn () => collect($this->getJson('/api/admin/radar/advertisers?filter[queue]=consented')->assertOk()->json('data'))->firstWhere('id', $this->annonceur->id);

        $this->assertSame(['sent' => 0, 'max' => 2, 'last_sent_at' => null, 'next_possible_at' => null], $ligne()['claim_reminders']);
        $this->relancer()->assertCreated();
        $this->assertSame(['sent' => 1, 'max' => 2, 'last_sent_at' => '2026-11-30T10:00:00+00:00', 'next_possible_at' => '2026-12-07T10:00:00+00:00'], $ligne()['claim_reminders']);
        // Une autre file ne calcule pas cette colonne.
        $this->assertArrayNotHasKey('claim_reminders', $this->getJson('/api/admin/radar/advertisers?filter[queue]=to_contact')->json('data.0') ?? []);
    }

    /** Le canal API ouvert : numéro du Radar configuré, gabarit `reclamation.v1` approuvé. */
    private function ouvrirLApi(): void
    {
        config([
            'whatsapp.base_uri' => 'https://graph.exemple.test/v21.0',
            'radar_whatsapp.driver' => 'cloud',
            'radar_whatsapp.phone_number_id' => '1098765432',
            'radar_whatsapp.access_token' => 'jeton-radar',
            'radar_whatsapp.templates' => ['accord.v3' => 'takussan_radar_accord_v3', 'reclamation.v1' => 'takussan_radar_reclamation_v1'],
        ]);
    }

    public function test_par_l_api_refusee_tant_que_le_gabarit_n_est_pas_approuve(): void
    {
        $this->accordRecu();
        Http::fake();

        $this->assertFalse($this->getJson($this->url())->json('data.api_channel_available'));
        $this->relancer(['channel' => 'api'])->assertStatus(422)->assertJsonPath('code', 'radar.whatsapp.template_missing');
        Http::assertNothingSent();
        $this->assertSame(0, RadarClaimReminder::query()->count());
    }

    public function test_par_l_api_le_gabarit_recoit_le_meme_lien_et_l_echeance(): void
    {
        $this->accordRecu();
        $this->ouvrirLApi();
        Http::fake(['graph.exemple.test/*' => Http::response(['messages' => [['id' => 'wamid.RAPPEL-1']]])]);

        $this->relancer(['channel' => 'api'])->assertCreated()->assertJsonPath('data.sent.channel', 'whatsapp_cloud');

        $ligne = RadarClaimReminder::query()->sole();
        $this->assertSame('wamid.RAPPEL-1', $ligne->provider_message_id);
        Http::assertSent(function ($requete) {
            $corps = json_encode($requete->data(), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);

            return str_contains($corps, 'takussan_radar_reclamation_v1')
                && str_contains($corps, 'https://front.exemple.test/fr/claim/'.$this->app->make(ClaimLinks::class)->token($this->annonceur, $this->message->fresh()->created_at))
                && str_contains($corps, '20 décembre 2026');
        });
    }

    /** @return array<string, array{0: int, 1: ?string}> réponse de Meta (statut), identifiant gardé */
    public static function envoisPartis(): array
    {
        return ['accepté par Meta' => [200, 'wamid.RAPPEL-1'], 'ambigu (5xx)' => [503, null]];
    }

    /**
     * TCK-3115 (P255.06, ADR-0081 §3) — l'écriture défaite APRÈS l'envoi : la relance est gardée, envoyée et ambiguë, avec
     * l'identifiant de Meta, sans rappeler Meta ; un second clic tombe sur l'écart de sept jours.
     */
    #[DataProvider('envoisPartis')]
    public function test_par_l_api_une_ecriture_defaite_apres_l_envoi_garde_la_relance_et_ne_rappelle_pas_meta(int $statut, ?string $identifiant): void
    {
        $this->accordRecu();
        $this->ouvrirLApi();
        Http::fake(['graph.exemple.test/*' => Http::response($statut === 200 ? ['messages' => [['id' => 'wamid.RAPPEL-1']]] : [], $statut)]);
        $texte = $this->getJson($this->url())->json('data.text');
        $defaites = 0;
        RadarClaimReminder::created(function () use (&$defaites): void {
            if ($defaites++ === 0) {
                throw new RuntimeException('écriture défaite');
            }
        });

        $this->relancer(['channel' => 'api'])->assertCreated()->assertJsonPath('data.reminders.sent', 1);
        $this->relancer(['channel' => 'api'])->assertStatus(422)->assertJsonPath('code', RadarClaimReminders::TOO_SOON);

        Http::assertSentCount(1);
        $ligne = RadarClaimReminder::query()->sole();
        $this->assertSame([RadarOutreachChannel::WhatsappCloud, $identifiant, 'ambiguous', $texte], [$ligne->channel, $ligne->provider_message_id, $ligne->provider_status, $ligne->message]);
        $this->assertSame(1, Activity::query()->where('event', 'radar_claim_reminder_sent')->count());
    }

    /** TCK-3115 — l'erreur vient APRÈS la validation (un effet `afterCommit`) : la relance écrite est rendue, pas doublée. */
    public function test_par_l_api_une_erreur_apres_la_validation_ne_double_pas_la_relance(): void
    {
        $this->accordRecu();
        $this->ouvrirLApi();
        Http::fake(['graph.exemple.test/*' => Http::response(['messages' => [['id' => 'wamid.RAPPEL-1']]])]);
        RadarClaimReminder::created(fn () => DB::afterCommit(fn () => throw new RuntimeException('effet défait')));

        $this->relancer(['channel' => 'api'])->assertCreated()->assertJsonPath('data.reminders.sent', 1);

        Http::assertSentCount(1);
        $this->assertSame('accepted', RadarClaimReminder::query()->sole()->provider_status);
    }

    /** TCK-3115 — rien n'est parti (« J'ai envoyé », ou refus franc de Meta) : l'erreur remonte, aucune relance n'est écrite. */
    public function test_sans_envoi_par_l_api_l_erreur_remonte_et_rien_n_est_ecrit(): void
    {
        $this->accordRecu();
        $this->ouvrirLApi();
        Http::fake(['graph.exemple.test/*' => Http::response(['error' => ['code' => 131026]], 400)]);
        $this->relancer(['channel' => 'api'])->assertStatus(502)->assertJsonPath('code', 'radar.whatsapp.send_failed');

        RadarClaimReminder::created(fn () => throw new RuntimeException('écriture défaite'));
        $this->relancer()->assertStatus(500);

        $this->assertSame(0, RadarClaimReminder::query()->count());
    }
}
