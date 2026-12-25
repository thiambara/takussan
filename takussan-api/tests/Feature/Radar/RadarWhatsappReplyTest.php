<?php

namespace Tests\Feature\Radar;

use App\Ai\Agents\RadarConsentVerification;
use App\Exceptions\ApiError;
use App\Jobs\Radar\PurgeRadarAdvertiser;
use App\Jobs\Radar\VerifyRadarConsentReply;
use App\Models\AiCall;
use App\Models\AiSuggestion;
use App\Models\Enums\AiModelRole;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\RadarConsentProof;
use App\Models\Enums\RadarListingStage;
use App\Models\Enums\RadarOutreachChannel;
use App\Models\Enums\RadarOutreachOutcome;
use App\Models\Enums\RadarVerificationStatus;
use App\Models\IntegrationWebhookLog;
use App\Models\RadarAdvertiser;
use App\Models\RadarClaimReminder;
use App\Models\RadarConsent;
use App\Models\RadarListing;
use App\Models\RadarOutreach;
use App\Models\User;
use App\Services\Ai\AiUsageRegistry;
use App\Services\Ai\PromptRepository;
use App\Services\Radar\ConsentMessageComposer;
use App\Services\Radar\RadarAdvertiserDirectory;
use App\Services\Radar\RadarFollowUps;
use App\Services\Radar\RadarPurger;
use App\Services\Radar\Whatsapp\RadarWhatsappInbox;
use App\Services\Webhooks\WebhookReplayer;
use App\Support\RadarPhone;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use RuntimeException;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\Ai\SocleIaDEssai;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-2395 (ADR-0077 §3, §5, AC2, AC3, AC5) — les réponses reçues sur le numéro WhatsApp du Radar. Le webhook est signé
 * et journalisé avant traitement ; une réponse devient une preuve `provider_message` À CONFIRMER, jamais un accord ; sa
 * vérification classe le texte sur `raisonnement`, et le code juge le numéro et les clauses. Aucun réseau ni modèle réel :
 * des corps de webhook écrits à la main, `RadarConsentVerification::fake()`.
 */
class RadarWhatsappReplyTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;
    use SocleIaDEssai;

    private const NUMERO = '+221741234567';

    private const NUMERO_RADAR = 'RADAR-222';

    private const JETON = 'jeton-url-radar';

    private const SECRET = 'secret-application-radar';

    private User $operateur;

    private RadarAdvertiser $annonceur;

    private RadarListing $annonce;

    private RadarOutreach $message;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-10-30 10:00:00');
        $this->installerSocleDEssai();
        config([
            'ai.roles.vision' => [['provider' => 'anthropic', 'model' => 'modele-v', 'max_tokens' => 2000]],
            'ai.roles.raisonnement' => [['provider' => 'anthropic', 'model' => 'modele-r', 'max_tokens' => 2000]],
            'ai.pricing.anthropic.modele-v' => ['input' => '3.0', 'output' => '15.0', 'cache_read' => '0.3', 'cache_write' => '3.75'],
            'ai.pricing.anthropic.modele-r' => ['input' => '3.0', 'output' => '15.0', 'cache_read' => '0.3', 'cache_write' => '3.75'],
            'app.frontend_url' => 'https://front.exemple.test',
            'radar_whatsapp.phone_number_id' => self::NUMERO_RADAR,
            'radar_whatsapp.webhook_url_token' => self::JETON,
            'radar_whatsapp.webhook_app_secret' => self::SECRET,
            'radar_whatsapp.webhook_verify_token' => 'jeton-verification-radar',
        ]);
        $this->app->instance(AiUsageRegistry::class, new AiUsageRegistry);
        $this->app->instance(PromptRepository::class, new PromptRepository);

        $this->operateur = $this->agirEnOperateur(PlatformProfileLevel::Support);
        $this->annonceur = RadarAdvertiser::factory()->create(['phone' => self::NUMERO, 'display_name' => 'Awa Fall']);
        $this->annonce = RadarListing::factory()->reviewed()->create(['radar_advertiser_id' => $this->annonceur->id, 'stage' => RadarListingStage::Contacted]);
        $this->message = $this->envoyeParLApi('wamid.ENVOYE-1');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function envoyeParLApi(string $wamid, array $attributs = []): RadarOutreach
    {
        $composer = $this->app->make(ConsentMessageComposer::class);
        $message = RadarOutreach::factory()->withListings($this->annonce)->sent()->create($attributs + [
            'radar_advertiser_id' => $this->annonceur->id, 'clauses_version' => 'accord.v2', 'channel' => RadarOutreachChannel::WhatsappCloud,
            'provider_message_id' => $wamid, 'provider_status' => 'accepted',
            'salutation' => 'Bonjour Awa,', 'summary' => 'votre appartement à Ouakam', 'message' => '',
            'created_by_id' => $this->operateur->id, 'sent_by_id' => $this->operateur->id,
        ]);
        $message->forceFill(['message' => $composer->compose('fr', 'Bonjour Awa,', 'votre appartement à Ouakam', 'accord.v2', $composer->claimUrlFor($message->load('advertiser')))])->save();

        return $message->refresh();
    }

    /** Un message texte de l'annonceur, tel que Meta le rapporte ; `context` : le message auquel il répond. */
    private function texte(string $corps, string $id = 'wamid.RECU-1', ?string $contexte = 'wamid.ENVOYE-1', string $de = '221741234567'): array
    {
        return ['from' => $de, 'id' => $id, 'timestamp' => '1793354400', 'type' => 'text', 'text' => ['body' => $corps]]
            + ($contexte === null ? [] : ['context' => ['from' => '221740000000', 'id' => $contexte]]);
    }

    /** @param  list<array<string, mixed>>  $messages */
    private function corps(array $messages, string $numero = self::NUMERO_RADAR): array
    {
        return ['object' => 'whatsapp_business_account', 'entry' => [['id' => 'WABA-RADAR', 'changes' => [[
            'field' => 'messages',
            'value' => [
                'messaging_product' => 'whatsapp',
                'metadata' => ['display_phone_number' => '221740000000', 'phone_number_id' => $numero],
                'contacts' => [['profile' => ['name' => 'Awa'], 'wa_id' => '221741234567']],
                'messages' => $messages,
            ],
        ]]]]];
    }

    private function recevoir(array $corps, ?string $jeton = null, ?string $secret = null, ?string $signature = null): TestResponse
    {
        $contenu = (string) json_encode($corps);

        return $this->call('POST', '/api/webhooks/whatsapp/radar/'.($jeton ?? self::JETON), [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT' => 'application/json',
            'HTTP_X_HUB_SIGNATURE_256' => $signature ?? 'sha256='.hash_hmac('sha256', $contenu, $secret ?? self::SECRET),
        ], $contenu);
    }

    private function lancer(RadarConsent $reponse): VerifyRadarConsentReply
    {
        $job = (new VerifyRadarConsentReply($reponse->id))->withFakeQueueInteractions();
        $this->app->call([$job, 'handle']);

        return $job;
    }

    /** @param  array<string, mixed>  $surcharge */
    private function sortie(array $surcharge = []): array
    {
        return $surcharge + [
            'transcript' => 'Annonceur : OUI', 'reply_text' => 'OUI', 'counterpart_phone' => null, 'counterpart_name' => null,
            'number_matches' => null, 'name_matches' => null, 'clauses_found' => [], 'classification' => 'consent', 'confidence' => 'high',
        ];
    }

    // --- AC2 : la réponse reçue -------------------------------------------------------------------

    public function test_ac2_un_oui_recu_par_le_webhook_cree_une_preuve_a_confirmer_avec_l_identifiant_du_message(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);

        $this->recevoir($this->corps([$this->texte('OUI')]))->assertOk()->assertJson(['ok' => true]);

        $reponse = RadarConsent::query()->sole();
        $this->assertSame(RadarConsentProof::ProviderMessage, $reponse->proof);
        $this->assertSame('wamid.RECU-1', $reponse->provider_message_id);
        $this->assertSame($this->message->id, $reponse->radar_outreach_id);
        $this->assertSame($this->annonceur->id, $reponse->radar_advertiser_id);
        $this->assertSame('Annonceur : OUI', $reponse->transcript);
        $this->assertSame(RadarVerificationStatus::Pending, $reponse->verification_status);
        $this->assertSame([], $reponse->capture_hashes);
        $this->assertNull($reponse->deposited_by_id);
        // Une preuve À CONFIRMER : rien n'est valide, rien ne bouge.
        $this->assertNull($reponse->confirmed_at);
        $this->assertNull($reponse->confirmed_by_id);
        $this->assertSame(0, RadarConsent::query()->valid()->count());
        $this->assertSame(RadarListingStage::Contacted, $this->annonce->fresh()->stage);
        $this->assertNull($this->message->fresh()->outcome);
        // La vérification part en file, sur la file des appels IA.
        Bus::assertDispatched(VerifyRadarConsentReply::class, fn (VerifyRadarConsentReply $job) => $job->replyId === $reponse->id && $job->queue === 'ai');
    }

    public function test_ac2_un_bouton_du_gabarit_vaut_un_texte(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);
        $bouton = ['from' => '221741234567', 'id' => 'wamid.BOUTON-1', 'timestamp' => '1793354400', 'type' => 'button',
            'button' => ['text' => 'OUI', 'payload' => 'OUI'], 'context' => ['from' => '221740000000', 'id' => 'wamid.ENVOYE-1']];

        $this->recevoir($this->corps([$bouton]))->assertOk();

        $this->assertSame('Annonceur : OUI', RadarConsent::query()->sole()->transcript);
    }

    /** TCK-3651 (P301.04) — le corps signé passe tel quel ; la réponse rangée est entière. */
    public function test_une_reponse_a_octet_nul_est_gardee_entiere(): void
    {
        $this->recevoir($this->corps([$this->texte("OUI\0 merci")]))->assertOk();

        $this->assertSame('Annonceur : OUI merci', RadarConsent::query()->sole()->transcript);
    }

    public function test_ac2_sans_contexte_la_reponse_va_au_dernier_message_envoye_par_l_api_a_ce_numero_et_jamais_a_un_message_manuel(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);
        Carbon::setTestNow('2026-10-31 10:00:00');
        // Plus récent, mais manuel : parti d'un autre téléphone, une réponse au numéro du Radar ne s'y rattache pas.
        RadarOutreach::factory()->withListings($this->annonce)->sent()->create(['radar_advertiser_id' => $this->annonceur->id]);

        $this->recevoir($this->corps([$this->texte('oui', contexte: null)]))->assertOk();

        $this->assertSame($this->message->id, RadarConsent::query()->sole()->radar_outreach_id);
    }

    public function test_ac2_une_reponse_au_message_relance_va_a_la_derniere_relance_envoyee(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);
        $relance = RadarOutreach::factory()->followUpOf($this->message)->withListings($this->annonce)->sent()->create([
            'channel' => RadarOutreachChannel::WhatsappCloud, 'provider_message_id' => 'wamid.RELANCE-1',
        ]);

        $this->recevoir($this->corps([$this->texte('OUI', contexte: 'wamid.ENVOYE-1')]))->assertOk();

        $this->assertSame($relance->id, RadarConsent::query()->sole()->radar_outreach_id);
    }

    public function test_ac2_un_vocal_est_garde_comme_reponse_mais_sa_verification_echoue_d_emblee(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);
        $vocal = ['from' => '221741234567', 'id' => 'wamid.VOCAL-1', 'timestamp' => '1793354400', 'type' => 'audio', 'audio' => ['id' => 'media-1', 'mime_type' => 'audio/ogg']];

        $this->recevoir($this->corps([$vocal]))->assertOk();

        $reponse = RadarConsent::query()->sole();
        $this->assertSame('Annonceur : [audio]', $reponse->transcript);
        $this->assertSame(RadarVerificationStatus::Failed, $reponse->verification_status);
        $this->assertSame(VerifyRadarConsentReply::REASON_NO_TEXT, $reponse->verification_reason);
        Bus::assertNotDispatched(VerifyRadarConsentReply::class);
    }

    public function test_un_numero_inconnu_ou_un_annonceur_qui_a_dit_stop_ne_laisse_rien(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);

        $this->recevoir($this->corps([$this->texte('Bonjour', 'wamid.INCONNU-1', null, '221749999999')]))->assertOk();
        $this->annonceur->forceFill(['do_not_contact_at' => now()])->save();
        $this->recevoir($this->corps([$this->texte('OUI', 'wamid.RECU-2')]))->assertOk();

        $this->assertSame(0, RadarConsent::query()->count());
        Bus::assertNotDispatched(VerifyRadarConsentReply::class);
    }

    // --- I-1 : le STOP reçu --------------------------------------------------------------------------

    /** I-1 (a) — le droit d'opposition « en répondant STOP » n'attend pas qu'un opérateur lise la réponse. */
    public function test_un_stop_recu_revoque_l_annonceur_des_la_reception(): void
    {
        Bus::fake([VerifyRadarConsentReply::class, PurgeRadarAdvertiser::class]);

        $this->recevoir($this->corps([$this->texte(' Stop. ', 'wamid.STOP-1')]))->assertOk();

        $this->assertNotNull($this->annonceur->fresh()->do_not_contact_at);
        $this->assertSame(RadarListingStage::DoNotContact, $this->annonce->fresh()->stage);
        $message = $this->message->fresh();
        $this->assertSame(RadarOutreachOutcome::Stop, $message->outcome);
        $this->assertNull($message->outcome_by_id);
        $this->assertSame(0, RadarConsent::query()->count());
        Bus::assertNotDispatched(VerifyRadarConsentReply::class);
        Bus::assertDispatched(PurgeRadarAdvertiser::class, fn (PurgeRadarAdvertiser $job): bool => $job->advertiserId === $this->annonceur->id);
        $journal = Activity::query()->where('event', 'radar_stop_received')->sole();
        $this->assertSame('wamid.STOP-1', $journal->properties['provider_message_id']);
        $this->assertSame(1, IntegrationWebhookLog::query()->sole()->matched_count);

        // Rejoué par Meta : rien de plus, la première date reste.
        $date = $this->annonceur->fresh()->do_not_contact_at;
        $this->recevoir($this->corps([$this->texte('STOP', 'wamid.STOP-1')]))->assertOk();
        $this->assertEquals($date, $this->annonceur->fresh()->do_not_contact_at);
        $this->assertSame(1, Activity::query()->where('event', 'radar_stop_received')->count());
    }

    // --- TCK-3185 (P255.01, ADR-0143 amendé) : après la purge de 90 jours ---------------------------

    private function purgerParLEcheance(): void
    {
        $this->annonce->forceFill(['purge_at' => now()->subMinute()])->save();
        $this->app->make(RadarPurger::class)->run();
        $this->assertNull($this->annonceur->fresh()->phone);
        $this->assertNull($this->annonceur->fresh()->do_not_contact_at);
    }

    public function test_un_stop_recu_apres_la_purge_se_rattache_par_l_empreinte_du_numero(): void
    {
        $this->purgerParLEcheance();
        // L'opérateur ne pourrait pas trancher un STOP dont le numéro est effacé : il s'applique, réglage ou non.
        config(['radar_whatsapp.auto_stop' => false]);

        $this->recevoir($this->corps([$this->texte('STOP', 'wamid.STOP-TARDIF')]))->assertOk();

        $annonceur = $this->annonceur->fresh();
        $this->assertNotNull($annonceur->do_not_contact_at);
        $this->assertSame([null, RadarPhone::hmac(self::NUMERO)], [$annonceur->phone, $annonceur->phone_hmac]);
        $this->assertSame(RadarOutreachOutcome::Stop, $this->message->fresh()->outcome);
        $this->assertSame(1, Activity::query()->where('event', 'radar_stop_received')->count());
        $this->assertSame(0, RadarConsent::query()->count());

        // Ce que lit la prochaine annonce de ce numéro : un refus, et le numéro ne revient pas sur la ligne (l'annonce saisie
        // elle-même : `RadarClaimDeclineTest`).
        $annuaire = $this->app->make(RadarAdvertiserDirectory::class);
        $this->assertSame($annonceur->id, $annuaire->refusedAmong([self::NUMERO])?->id);
        $this->assertNull($annuaire->findOrCreate(self::NUMERO)->phone);
    }

    /** L'empreinte ne sert qu'à enregistrer le refus : une autre réponse ne ranime ni le numéro ni une conversation. */
    public function test_une_autre_reponse_recue_apres_la_purge_ne_laisse_rien(): void
    {
        $this->purgerParLEcheance();

        $this->recevoir($this->corps([$this->texte('OUI', 'wamid.TARDIF')]))->assertOk();

        $this->assertSame(0, RadarConsent::query()->count());
        $this->assertSame([null, null], [$this->annonceur->fresh()->phone, $this->annonceur->fresh()->do_not_contact_at]);
    }

    /** Une empreinte écrite sous une clé remplacée depuis reste reconnue (TCK-2414). */
    public function test_un_stop_tardif_reconnait_une_empreinte_d_une_ancienne_cle(): void
    {
        $this->purgerParLEcheance();
        $ancienne = config('app.key');
        config(['radar.phone_hmac_key' => 'cle-neuve-du-radar', 'app.previous_keys' => [$ancienne]]);

        $this->recevoir($this->corps([$this->texte('STOP', 'wamid.STOP-ANCIEN', null)]))->assertOk();

        $this->assertNotNull($this->annonceur->fresh()->do_not_contact_at);
    }

    // --- TCK-3191 (P255.02, ADR-0143 amendé) : une réponse reçue après l'accord ----------------------

    /** Un accord confirmé hier sur ce message, une relance de réclamation envoyée depuis, et l'annonceur pris en charge. */
    private function accordPuisRelance(RadarOutreach $message, string $relance = 'wamid.RECLAMATION-1'): void
    {
        $this->annonce->forceFill(['stage' => RadarListingStage::Consented])->save();
        $message->forceFill(['outcome' => RadarOutreachOutcome::Consented, 'outcome_at' => now()->subDay(), 'outcome_by_id' => $this->operateur->id])->save();
        RadarConsent::factory()->confirmed($this->operateur)->create(['radar_outreach_id' => $message->id, 'settled_at' => now()->subDay(), 'settled_by_id' => $this->operateur->id]);
        RadarClaimReminder::query()->create([
            'radar_advertiser_id' => $this->annonceur->id, 'radar_outreach_id' => $message->id, 'version' => 'reclamation.v1', 'locale' => 'fr',
            'message' => 'Votre lien', 'channel' => RadarOutreachChannel::WhatsappCloud, 'provider_message_id' => $relance, 'provider_status' => 'sent',
            'sent_at' => now()->subHour(), 'sent_by_id' => $this->operateur->id,
        ]);
        $this->prendre();
    }

    private function prendre(): void
    {
        $this->postJson("/api/admin/radar/advertisers/{$this->annonceur->id}/claim")->assertOk();
    }

    /** L'accord envoyé à la main : aucun message de cet annonceur n'est parti par l'API. */
    private function accordManuel(): RadarOutreach
    {
        $this->message->forceFill(['channel' => RadarOutreachChannel::WhatsappManual, 'provider_message_id' => null, 'provider_status' => null])->save();

        return $this->message;
    }

    /** La réponse « Non merci » à la relance : enregistrée, dans la file, et rien ne part. */
    private function assertRetenue(): RadarConsent
    {
        $reponse = RadarConsent::query()->where('proof', RadarConsentProof::ProviderMessage->value)->sole();
        $this->assertSame($this->message->id, $reponse->radar_outreach_id);
        $this->assertSame([$this->annonceur->id], $this->file('replied'));
        // Huit jours plus tard, l'écart entre deux relances est passé : seule la réponse retient l'envoi.
        $this->travel(8)->days();
        $this->prendre();
        $relance = "/api/admin/radar/advertisers/{$this->annonceur->id}/claim-reminder";
        $this->assertSame(['radar.claim_reminder.reply_pending'], $this->getJson($relance)->assertOk()->json('data.blocking'));
        $this->postJson($relance)->assertStatus(409)->assertJsonPath('code', 'radar.claim_reminder.reply_pending');
        $this->assertSame(1, RadarClaimReminder::query()->count());

        return $reponse;
    }

    /** @return list<int> */
    private function file(string $file): array
    {
        return array_column($this->getJson("/api/admin/radar/advertisers?filter[queue]={$file}")->assertOk()->json('data'), 'id');
    }

    private function trancher(RadarConsent $reponse, array $corps): TestResponse
    {
        return $this->postJson("/api/admin/radar/consents/{$reponse->id}/settle", $corps);
    }

    public function test_tck_3191_une_reponse_a_la_relance_retient_tout_envoi_et_lue_sans_suite_le_rouvre(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);
        $this->accordPuisRelance($this->message);

        $this->recevoir($this->corps([$this->texte('Merci, je regarde ce soir', contexte: 'wamid.RECLAMATION-1')]))->assertOk();

        $reponse = $this->assertRetenue();
        $this->postJson("/api/admin/radar/advertisers/{$this->annonceur->id}/outreaches", ['listing_ids' => [$this->annonce->id], 'locale' => 'fr'])
            ->assertStatus(409)->assertJsonPath('code', 'radar.outreach.reply_pending');

        $carte = $this->trancher($reponse, ['decision' => 'read'])->assertOk()->json('data');

        $this->assertSame('consented', $carte['outcome']);
        $rendue = collect($carte['consents'])->firstWhere('id', $reponse->id);
        $this->assertSame([now()->toIso8601String(), $this->operateur->id], [$rendue['settled_at'], $rendue['settled_by']['id']]);
        $reponse->refresh();
        $this->assertNull($reponse->confirmed_at);
        $this->assertSame([], $this->file('replied'));
        $this->assertSame([$this->annonceur->id], $this->file('consented'));
        $this->assertNull($this->annonceur->fresh()->do_not_contact_at);
        $this->postJson("/api/admin/radar/advertisers/{$this->annonceur->id}/claim-reminder")->assertCreated();
        $journal = Activity::query()->where('event', 'radar_consent_reply_settled')->sole();
        $this->assertSame(['read', $reponse->id, $this->operateur->id], [$journal->properties['decision'], $journal->properties['consent_id'], $journal->causer_id]);
        $this->assertStringNotContainsString('je regarde', (string) json_encode($journal->properties));

        // Tranchée une fois.
        $this->trancher($reponse, ['decision' => 'stop'])->assertStatus(409)->assertJsonPath('code', 'radar.consent.already_settled');
    }

    public function test_tck_3191_apres_un_accord_envoye_a_la_main_la_reponse_se_rattache_et_un_refus_clair_vaut_stop(): void
    {
        Bus::fake([VerifyRadarConsentReply::class, PurgeRadarAdvertiser::class]);
        $this->accordPuisRelance($this->accordManuel());

        $this->recevoir($this->corps([$this->texte('Non merci, retirez mes annonces', contexte: 'wamid.RECLAMATION-1')]))->assertOk();

        $reponse = $this->assertRetenue();
        $reponse->forceFill(['ai_verdict' => ['classification' => 'refusal'], 'verification_status' => 'done'])->save();
        // Un refus clair se tranche en STOP : le lire « sans suite » contre ce verdict demande un motif écrit.
        $this->trancher($reponse, ['decision' => 'read'])->assertStatus(422)->assertJsonPath('code', 'radar.consent.refusal_reason_required');
        $this->assertNull($reponse->fresh()->settled_at);

        $this->trancher($reponse, ['decision' => 'stop'])->assertOk();

        $this->assertNotNull($this->annonceur->fresh()->do_not_contact_at);
        $this->assertSame(RadarListingStage::DoNotContact, $this->annonce->fresh()->stage);
        $this->assertSame(0, RadarConsent::query()->valid()->count());
        $this->assertNotNull($reponse->fresh()->settled_at);
        $this->assertSame([], $this->file('replied'));
        Bus::assertDispatched(PurgeRadarAdvertiser::class, fn (PurgeRadarAdvertiser $job): bool => $job->advertiserId === $this->annonceur->id);
        $journal = Activity::query()->where('event', 'radar_consent_reply_settled')->sole();
        $this->assertSame(['stop', [$this->annonce->id]], [$journal->properties['decision'], $journal->properties['listing_ids']]);
    }

    /** Un motif écrit suffit : l'opérateur juge, le verdict n'ouvre ni ne ferme rien (ADR-0077 §3). */
    public function test_tck_3191_un_refus_lu_sans_suite_garde_son_motif_au_journal(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);
        $this->accordPuisRelance($this->message);
        $this->recevoir($this->corps([$this->texte('Non merci, pas ce soir', contexte: null)]))->assertOk();
        $reponse = RadarConsent::query()->where('provider_message_id', 'wamid.RECU-1')->sole();
        $reponse->forceFill(['ai_verdict' => ['classification' => 'refusal'], 'verification_status' => 'done'])->save();

        $this->trancher($reponse, ['decision' => 'read', 'reason' => 'Il parle du rendez-vous, pas de l’accord.'])->assertOk();

        $this->assertNotNull($reponse->fresh()->settled_at);
        $this->assertSame('Il parle du rendez-vous, pas de l’accord.', Activity::query()->where('event', 'radar_consent_reply_settled')->sole()->properties['reason']);
    }

    /** Sans contexte, un accord envoyé à la main reçoit la réponse quand rien n'est parti par l'API. */
    public function test_tck_3191_sans_contexte_un_accord_manuel_recoit_la_reponse_mais_pas_un_message_manuel_sans_accord(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);
        $manuel = $this->accordManuel();
        $this->recevoir($this->corps([$this->texte('Bonjour', 'wamid.AVANT', null)]))->assertOk();
        $this->assertSame(0, RadarConsent::query()->count());

        $this->accordPuisRelance($manuel);
        $this->recevoir($this->corps([$this->texte('Bonjour', 'wamid.APRES', null)]))->assertOk();

        $this->assertSame($manuel->id, RadarConsent::query()->where('provider_message_id', 'wamid.APRES')->sole()->radar_outreach_id);
    }

    /** L'identifiant de la relance l'emporte sur le dernier message parti par l'API, même plus récent. */
    public function test_tck_3191_une_reponse_a_la_relance_va_a_son_accord_et_non_au_dernier_envoi_par_l_api(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);
        $accord = $this->accordManuel();
        $this->accordPuisRelance($accord);
        $this->envoyeParLApi('wamid.AUTRE-ANNONCE');

        $this->recevoir($this->corps([$this->texte('Non merci', contexte: 'wamid.RECLAMATION-1')]))->assertOk();

        $this->assertSame($accord->id, RadarConsent::query()->where('provider_message_id', 'wamid.RECU-1')->sole()->radar_outreach_id);
    }

    public function test_tck_3191_trancher_exige_la_prise_en_charge_un_message_clos_et_une_issue_connue(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);
        $this->recevoir($this->corps([$this->texte('Une question', 'wamid.OUVERT')]))->assertOk();
        $ouverte = RadarConsent::query()->sole();
        $this->trancher($ouverte, ['decision' => 'read'])->assertStatus(409)->assertJsonPath('code', 'radar.advertiser.claim_required');
        $this->prendre();
        $this->trancher($ouverte, ['decision' => 'refused'])->assertUnprocessable()->assertJsonValidationErrors('decision');
        // Un message encore ouvert se tranche par son issue : `recordOutcome()` reste le seul geste qui la pose.
        $this->trancher($ouverte, ['decision' => 'read'])->assertStatus(409)->assertJsonPath('code', 'radar.consent.outcome_required');

        // L'issue tranche les réponses déjà reçues ; une réponse arrivée après elle se juge sur elle-même.
        $this->postJson("/api/admin/radar/outreaches/{$this->message->id}/outcome", ['outcome' => 'question'])->assertOk();
        $this->assertSame([$this->operateur->id, true], [$ouverte->fresh()->settled_by_id, $ouverte->fresh()->settled_at !== null]);
        $this->assertSame([], $this->file('replied'));
        $this->recevoir($this->corps([$this->texte('Et le prix ?', 'wamid.ENCORE')]))->assertOk();
        $this->assertSame([$this->annonceur->id], $this->file('replied'));

        $this->agirEnOperateur(PlatformProfileLevel::Viewer);
        $this->trancher($ouverte, ['decision' => 'read'])->assertForbidden();
    }

    /** La suggestion de l'IA se décide avec la réponse, même quand la vérification finit après l'opérateur. */
    public function test_tck_3191_la_suggestion_de_l_ia_ne_reste_pas_en_attente_apres_lue_sans_suite(): void
    {
        $this->accordPuisRelance($this->message);
        RadarConsentVerification::fake([$this->sortie(['classification' => 'question', 'reply_text' => 'Et après ?', 'transcript' => 'Annonceur : Et après ?'])]);
        Bus::fake([VerifyRadarConsentReply::class]);
        $this->recevoir($this->corps([$this->texte('Et après ?', contexte: 'wamid.RECLAMATION-1')]))->assertOk();
        $reponse = RadarConsent::query()->where('provider_message_id', 'wamid.RECU-1')->sole();

        $this->trancher($reponse, ['decision' => 'read'])->assertOk();
        $this->lancer($reponse);

        $this->assertSame(RadarVerificationStatus::Done, $reponse->fresh()->verification_status);
        $this->assertSame(['rejected'], AiSuggestion::query()->pluck('decision')->map(fn ($d) => $d->value)->all());
    }

    /** La migration : ce que l'issue d'un message avait déjà vu est tranché avec elle ; ce qui est arrivé après ne l'est pas. */
    public function test_tck_3191_la_migration_tranche_les_reponses_deja_couvertes_par_une_issue(): void
    {
        $migration = require database_path('migrations/2026_12_23_319100_add_settlement_to_radar_consents.php');
        $migration->down();
        $this->message->forceFill(['outcome' => RadarOutreachOutcome::Consented, 'outcome_at' => now(), 'outcome_by_id' => $this->operateur->id])->save();
        $ouvert = $this->envoyeParLApi('wamid.OUVERT');
        $reponse = fn (int $message, string $recue): int => DB::table('radar_consents')->insertGetId([
            'radar_outreach_id' => $message, 'radar_advertiser_id' => $this->annonceur->id, 'proof' => 'provider_message', 'created_at' => $recue, 'updated_at' => $recue,
        ]);
        $avant = $reponse($this->message->id, '2026-10-30 09:00:00');
        $apres = $reponse($this->message->id, '2026-10-30 11:00:00');
        $sansIssue = $reponse($ouvert->id, '2026-10-30 09:00:00');

        $migration->up();

        $this->assertEquals([now(), $this->operateur->id], [RadarConsent::query()->find($avant)->settled_at, RadarConsent::query()->find($avant)->settled_by_id]);
        $this->assertSame([null, null], [RadarConsent::query()->find($apres)->settled_at, RadarConsent::query()->find($sansIssue)->settled_at]);
        $this->assertEqualsCanonicalizing([$apres, $sansIssue], $this->app->make(RadarFollowUps::class)->pendingReplies()->pluck('id')->all());
    }

    /** Exactement STOP, aux espaces, à la casse, à la ponctuation finale et aux marques invisibles près (TCK-3653) ; tout autre texte reste une réponse à trancher. */
    public function test_seul_un_texte_qui_vaut_exactement_stop_est_un_stop(): void
    {
        foreach (['STOP', 'Stop.', 'stop !', '  sToP  ', 'STOP!!', 'Stop…', "STOP\u{FE0F}", "\u{2068}STOP\u{2069}", "\u{200E}Stop\u{200B}."] as $texte) {
            $this->assertTrue(RadarWhatsappInbox::isStop($texte), $texte);
        }
        foreach (['STOP svp', 'Non merci, stop', 'stopper', 'Arrêtez', 'S T O P', "ST\nOP", '.stop', 'STOP 🛑', "\u{2068}stop\u{2069} svp", 'Arrêt', 'OUI'] as $texte) {
            $this->assertFalse(RadarWhatsappInbox::isStop($texte), $texte);
        }

        Bus::fake([VerifyRadarConsentReply::class, PurgeRadarAdvertiser::class]);
        $this->recevoir($this->corps([$this->texte('Non merci, stop', 'wamid.NON-1')]))->assertOk();

        $this->assertNull($this->annonceur->fresh()->do_not_contact_at);
        $this->assertSame(RadarVerificationStatus::Pending, RadarConsent::query()->sole()->verification_status);
        Bus::assertNotDispatched(PurgeRadarAdvertiser::class);
    }

    /** `radar_whatsapp.auto_stop = false` : le STOP redevient une réponse que l'opérateur tranche. */
    public function test_sans_auto_stop_un_stop_reste_une_reponse_a_trancher(): void
    {
        Bus::fake([VerifyRadarConsentReply::class, PurgeRadarAdvertiser::class]);
        config(['radar_whatsapp.auto_stop' => false]);

        $this->recevoir($this->corps([$this->texte('STOP', 'wamid.STOP-2')]))->assertOk();

        $this->assertNull($this->annonceur->fresh()->do_not_contact_at);
        $this->assertSame('Annonceur : STOP', RadarConsent::query()->sole()->transcript);
        Bus::assertNotDispatched(PurgeRadarAdvertiser::class);
    }

    /** Banc de la vérification (B1) : après un STOP reçu, aucune relance ne part par l'API. */
    public function test_apres_un_stop_recu_aucune_relance_ne_part_par_l_api(): void
    {
        Bus::fake([VerifyRadarConsentReply::class, PurgeRadarAdvertiser::class]);
        config(['radar_whatsapp.driver' => 'cloud', 'radar_whatsapp.access_token' => 'jeton-radar', 'whatsapp.base_uri' => 'https://graph.exemple.test/v21.0']);
        $this->recevoir($this->corps([$this->texte('STOP', 'wamid.STOP-3')]))->assertOk();

        Carbon::setTestNow('2026-11-15 10:00:00');
        $this->assertSame([], $this->app->make(RadarFollowUps::class)->due()->pluck('id')->all());
        $relance = RadarOutreach::factory()->followUpOf($this->message)->withListings($this->annonce)->create([
            'clauses_version' => ConsentMessageComposer::CLAUSES_VERSION, 'salutation' => 'Bonjour Awa,', 'summary' => 'votre appartement à Ouakam', 'message' => 'x',
            'created_by_id' => $this->operateur->id,
        ]);
        Http::fake();
        $this->postJson("/api/admin/radar/advertisers/{$this->annonceur->id}/claim");

        $this->postJson("/api/admin/radar/outreaches/{$relance->id}/send")->assertStatus(422)->assertJsonPath('code', 'radar.advertiser.do_not_contact');
        Http::assertNothingSent();
    }

    // --- AC3 : le webhook -------------------------------------------------------------------------

    public function test_ac3_un_jeton_d_url_faux_rend_404_et_laisse_une_ligne_rejetee_sans_corps(): void
    {
        $this->recevoir($this->corps([$this->texte('OUI')]), jeton: 'faux')->assertNotFound();

        $ligne = IntegrationWebhookLog::query()->sole();
        $this->assertSame(IntegrationWebhookLog::STATUS_REJECTED, $ligne->status);
        $this->assertSame('whatsapp_cloud_radar', $ligne->provider);
        $this->assertNull($ligne->authenticated_at);
        $this->assertNull($ligne->getAttributes()['body']);
        $this->assertSame(0, RadarConsent::query()->count());
    }

    public function test_ac3_une_signature_fausse_ou_absente_ou_un_secret_vide_rend_403(): void
    {
        $this->recevoir($this->corps([$this->texte('OUI')]), secret: 'autre-secret')->assertForbidden()->assertJsonPath('code', 'webhook.signature_invalid');
        $this->recevoir($this->corps([$this->texte('OUI')]), signature: '')->assertForbidden()->assertJsonPath('code', 'webhook.signature_invalid');
        // Le secret des NOTIFICATIONS ne signe pas un webhook du Radar.
        config(['whatsapp.webhook_app_secret' => 'secret-notifications']);
        $this->recevoir($this->corps([$this->texte('OUI')]), secret: 'secret-notifications')->assertForbidden();
        config(['radar_whatsapp.webhook_app_secret' => '']);
        $this->recevoir($this->corps([$this->texte('OUI')]), secret: '')->assertForbidden()->assertJsonPath('code', 'webhook.signature_not_configured');

        $this->assertSame(0, RadarConsent::query()->count());
        $this->assertSame(4, IntegrationWebhookLog::query()->where('status', IntegrationWebhookLog::STATUS_REJECTED)->count());
    }

    public function test_ac3_la_ligne_du_journal_est_ecrite_authentifiee_et_sa_vue_ne_garde_ni_le_texte_ni_le_numero(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);

        $this->recevoir($this->corps([$this->texte('OUI je suis d accord')]))->assertOk();

        $ligne = IntegrationWebhookLog::query()->sole();
        $this->assertSame(IntegrationWebhookLog::STATUS_PROCESSED, $ligne->status);
        $this->assertSame('whatsapp', $ligne->channel);
        $this->assertSame('whatsapp_cloud_radar', $ligne->provider);
        $this->assertSame('whatsapp.webhook.radar', $ligne->route_name);
        $this->assertNotNull($ligne->authenticated_at);
        $this->assertSame('wamid.RECU-1', $ligne->external_id);
        $this->assertSame(1, $ligne->matched_count);
        $vue = json_encode($ligne->payload);
        $this->assertStringContainsString('wamid.RECU-1', $vue);
        $this->assertStringNotContainsString('accord', $vue);
        $this->assertStringNotContainsString('741234567', $vue);
    }

    public function test_ac3_le_meme_identifiant_recu_deux_fois_ne_cree_qu_une_reponse(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);

        $this->recevoir($this->corps([$this->texte('OUI')]))->assertOk();
        $this->recevoir($this->corps([$this->texte('OUI')]))->assertOk();

        $this->assertSame(1, RadarConsent::query()->count());
        Bus::assertDispatchedTimes(VerifyRadarConsentReply::class, 1);
        $this->assertSame([1, 0], IntegrationWebhookLog::query()->orderBy('id')->pluck('matched_count')->all());
    }

    public function test_ac3_un_message_adresse_a_un_autre_numero_que_celui_du_radar_n_est_pas_lu(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);

        $this->recevoir($this->corps([$this->texte('OUI')], numero: 'NOTIF-111'))->assertOk();
        config(['radar_whatsapp.phone_number_id' => '']);
        $this->recevoir($this->corps([$this->texte('OUI')], numero: ''))->assertOk();

        $this->assertSame(0, RadarConsent::query()->count());
    }

    /**
     * I-2 — le corps chiffré d'une ligne du Radar garde le texte, le numéro et le nom de profil de quiconque écrit, tiers
     * inconnus compris : il est effacé à la clôture, quelle que soit l'issue (appariée, non appariée, échouée), et la
     * ligne ne se rejoue pas. Le contrôle porte sur `body`, pas seulement sur la vue expurgée.
     */
    public function test_ac3_le_corps_d_une_ligne_du_radar_est_efface_a_la_cloture_quelle_que_soit_l_issue(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);

        $this->recevoir($this->corps([$this->texte('OUI je suis d accord')]))->assertOk();
        $this->recevoir($this->corps([$this->texte('Mon secret personnel', 'wamid.TIERS-1', null, '221749998877')]))->assertOk();
        // Une panne pendant le traitement : la ligne échoue, son corps part quand même.
        RadarConsent::creating(fn () => throw new RuntimeException('panne'));
        $this->recevoir($this->corps([$this->texte('OUI', 'wamid.RECU-3')]))->assertServerError();

        $lignes = IntegrationWebhookLog::query()->orderBy('id')->get();
        $this->assertSame([IntegrationWebhookLog::STATUS_PROCESSED, IntegrationWebhookLog::STATUS_PROCESSED, IntegrationWebhookLog::STATUS_FAILED], $lignes->pluck('status')->all());
        $this->assertSame([1, 0], $lignes->take(2)->pluck('matched_count')->all());
        foreach ($lignes as $ligne) {
            $this->assertNotNull($ligne->authenticated_at);
            $this->assertNull(DB::table('integration_webhook_logs')->where('id', $ligne->id)->value('body'));
            $this->assertFalse($ligne->isReplayable());
            $this->assertFalse(IntegrationWebhookLog::query()->select(['id', 'provider', 'status', 'matched_count', 'authenticated_at', 'body_truncated'])->find($ligne->id)->isReplayable());
        }
        try {
            app(WebhookReplayer::class)->replay($lignes[1], $this->operateur);
            $this->fail('Une ligne du Radar ne se rejoue pas.');
        } catch (ApiError $refus) {
            $this->assertSame('webhook_log.not_replayable', $refus->errorCode);
        }
    }

    public function test_ac3_la_verification_d_abonnement_rend_le_defi_sous_le_jeton_du_radar_seul(): void
    {
        $url = '/api/webhooks/whatsapp/radar/'.self::JETON.'?hub.mode=subscribe&hub.challenge=defi-42&hub.verify_token=';

        $this->get($url.'jeton-verification-radar')->assertOk()->assertSeeText('defi-42');
        config(['whatsapp.webhook_verify_token' => 'jeton-verification-notifications']);
        $this->get($url.'jeton-verification-notifications')->assertForbidden();
        $this->get('/api/webhooks/whatsapp/radar/faux?hub.mode=subscribe&hub.challenge=x&hub.verify_token=jeton-verification-radar')->assertNotFound();
    }

    // --- AC5 : la vérification d'une réponse texte -----------------------------------------------

    public function test_ac5_la_reponse_texte_se_verifie_sur_raisonnement_et_le_code_juge_le_numero_et_les_clauses(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);
        $this->recevoir($this->corps([$this->texte('OUI')]))->assertOk();
        $reponse = RadarConsent::query()->sole();
        $recu = null;
        $pieces = null;
        RadarConsentVerification::fake(function (string $prompt, Collection $attachments) use (&$recu, &$pieces) {
            $recu = $prompt;
            $pieces = $attachments->count();

            return $this->sortie();
        });

        $this->lancer($reponse)->assertNotReleased();

        $reponse->refresh();
        $this->assertSame(RadarVerificationStatus::Done, $reponse->verification_status);
        $this->assertSame('Annonceur : OUI', $reponse->transcript);
        $verdict = $reponse->ai_verdict;
        $this->assertSame('consent', $verdict['classification']);
        $this->assertTrue($verdict['number_matches']);
        $this->assertSame('code', $verdict['number_checked_by']);
        $this->assertSame([1, 2, 3, 4], $verdict['clauses_found']);
        $this->assertTrue($verdict['clauses_complete']);
        $this->assertSame([], $verdict['discordances']);
        $this->assertNull($reponse->confirmed_at);
        // Ce que reçoit le modèle : le message envoyé exact et le texte reçu délimité, sans capture ni numéro.
        $this->assertSame(0, $pieces);
        $this->assertStringContainsString($this->message->message, (string) $recu);
        $this->assertStringContainsString('source="message"', (string) $recu);
        $this->assertStringNotContainsString('Numéro attendu', (string) $recu);
        $appel = AiCall::query()->sole();
        $this->assertSame(AiModelRole::Raisonnement, $appel->role);
        $this->assertSame(2, (int) $appel->prompt_version);
        $this->assertSame($this->operateur->id, $appel->actor_id);
    }

    public function test_ac5_un_oui_classe_accord_se_confirme_sans_motif_par_l_operateur(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);
        $this->recevoir($this->corps([$this->texte('OUI')]))->assertOk();
        RadarConsentVerification::fake([$this->sortie()]);
        $this->lancer(RadarConsent::query()->sole());
        $this->postJson("/api/admin/radar/advertisers/{$this->annonceur->id}/claim")->assertOk();

        $this->postJson("/api/admin/radar/outreaches/{$this->message->id}/outcome", ['outcome' => 'consented'])
            ->assertOk()->assertJsonPath('data.outcome', 'consented');

        $reponse = RadarConsent::query()->sole();
        $this->assertSame($this->operateur->id, $reponse->confirmed_by_id);
        $this->assertNull($reponse->confirmation_reason);
        $this->assertSame(RadarListingStage::Consented, $this->annonce->fresh()->stage);
    }

    public function test_ac5_une_reponse_classee_autrement_qu_accord_exige_un_motif_pour_etre_confirmee(): void
    {
        Bus::fake([VerifyRadarConsentReply::class]);
        $this->recevoir($this->corps([$this->texte('on verra')]))->assertOk();
        RadarConsentVerification::fake([$this->sortie(['classification' => 'ambiguous', 'reply_text' => 'on verra'])]);
        $this->lancer(RadarConsent::query()->sole());
        $this->postJson("/api/admin/radar/advertisers/{$this->annonceur->id}/claim")->assertOk();

        $this->postJson("/api/admin/radar/outreaches/{$this->message->id}/outcome", ['outcome' => 'consented'])
            ->assertStatus(422)->assertJsonPath('code', 'radar.consent.reason_required');

        $this->assertSame(['not_consent'], RadarConsent::query()->sole()->ai_verdict['discordances']);
        $this->assertNull(RadarConsent::query()->sole()->confirmed_at);
    }
}
