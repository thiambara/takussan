<?php

namespace Tests\Feature\Owners;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\UserStatus;
use App\Models\Integration;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\MessageRelay;
use App\Models\NotificationPreference;
use App\Models\NotificationTemplate;
use App\Models\OwnerWeeklyDigest;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Notifications\OwnerWeeklyDigestNotification;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Notifications\PreferenceResolver;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Support\Pont\FauxCanal;

/**
 * TCK-2985 (ADR-0132 § 6) — le résumé du lundi du bailleur : un par (bailleur, agence), cloisonné ; seulement à qui
 * l'a activé (jamais par défaut, e-mail compris) ; idempotent par semaine ; la semaine écoulée en heure de Dakar ;
 * par e-mail sans WhatsApp, jamais par SMS ni dans la cloche ; planifié lundi 09:00 `Africa/Dakar`.
 */
class ResumeDuLundiTest extends ApiTestCase
{
    use RefreshDatabase;

    private User $bailleur;

    private Agency $agenceA;

    private Agency $agenceB;

    private Property $bienA;

    private Property $bienB;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        // Lundi 23 novembre 2026, 09:00 à Dakar (UTC+0) : la semaine écoulée va du 16 au 23 novembre exclu.
        Carbon::setTestNow(Carbon::parse('2026-11-23 09:00:00', 'Africa/Dakar'));

        $this->bailleur = User::factory()->create(['email' => 'bailleur@example.test']);
        $this->agenceA = Agency::factory()->create(['name' => 'Agence Almadies']);
        $this->agenceB = Agency::factory()->create(['name' => 'Agence Baobab']);
        foreach ([$this->agenceA, $this->agenceB] as $agence) {
            OwnerProfile::query()->firstOrCreate(['user_id' => $this->bailleur->id, 'agency_id' => $agence->id]);
        }
        $this->bienA = Property::factory()->create(['user_id' => $this->bailleur->id, 'agency_id' => $this->agenceA->id]);
        $this->bienB = Property::factory()->create(['user_id' => $this->bailleur->id, 'agency_id' => $this->agenceB->id]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function activer(User $user, string $canal = PreferenceResolver::CHANNEL_EMAIL, bool $allume = true): void
    {
        // Un compte neuf a déjà ses lignes de préférence (aux défauts) : la case se règle comme l'écran la règle.
        NotificationPreference::query()->updateOrCreate(
            ['user_id' => $user->id, 'event_type' => PreferenceResolver::OWNER_WEEKLY_DIGEST, 'channel' => $canal],
            ['enabled' => $allume],
        );
    }

    private function encaisse(Property $bien, int $montant, string $quand, string $devise = 'XOF'): void
    {
        $bail = Lease::factory()->create([
            'property_id' => $bien->id, 'agency_id' => $bien->agency_id, 'landlord_id' => $this->bailleur->id, 'status' => LeaseStatus::Active,
        ]);
        LeasePayment::factory()->create([
            'lease_id' => $bail->id, 'amount' => $montant, 'currency' => $devise, 'status' => PaymentStatus::Paid, 'paid_at' => Carbon::parse($quand, 'Africa/Dakar'),
        ]);
    }

    /** @return list<array<string, mixed>> les paramètres des résumés envoyés au bailleur */
    private function resumes(): array
    {
        $params = [];
        Notification::assertSentTo($this->bailleur, OwnerWeeklyDigestNotification::class, function (OwnerWeeklyDigestNotification $n) use (&$params) {
            $params[] = $n->params;

            return true;
        });

        return $params;
    }

    /** AC1 — un bailleur de deux agences reçoit deux résumés ; chacun ne compte que les biens de son agence. */
    public function test_ac1_deux_agences_deux_resumes_cloisonnes(): void
    {
        $this->activer($this->bailleur);
        $this->encaisse($this->bienA, 100000, '2026-11-18 10:00:00');
        $this->encaisse($this->bienB, 250000, '2026-11-19 10:00:00');
        $this->encaisse($this->bienB, 50000, '2026-11-20 10:00:00');

        $this->artisan('owners:weekly-digest')->assertSuccessful();

        $parAgence = collect($this->resumes())->keyBy('agency');
        $this->assertCount(2, $parAgence);
        $this->assertSame(1, $parAgence['Agence Almadies']['paid_count']);
        $this->assertSame('100000.00', $parAgence['Agence Almadies']['paid_total']['amount']);
        $this->assertSame(2, $parAgence['Agence Baobab']['paid_count']);
        $this->assertSame('300000.00', $parAgence['Agence Baobab']['paid_total']['amount']);
    }

    /** TCK-3240 (P268.08) — deux devises se suivent dans la même variable, sans s'additionner. */
    public function test_un_montant_par_devise_dans_la_meme_variable(): void
    {
        $this->activer($this->bailleur);
        $this->encaisse($this->bienA, 100000, '2026-11-18 10:00:00');
        $this->encaisse($this->bienA, 1000, '2026-11-19 10:00:00', 'EUR');
        $this->encaisse($this->bienB, 250, '2026-11-19 10:00:00', 'EUR');

        $this->artisan('owners:weekly-digest')->assertSuccessful();

        $parAgence = collect($this->resumes())->keyBy('agency');
        $this->assertSame(2, $parAgence['Agence Almadies']['paid_count']);
        $dire = fn (string $agence, string $langue): string => str_replace(["\u{202F}", "\u{00A0}"], ' ', app(NotificationRenderer::class)
            ->format(NotificationCode::OwnerWeeklyDigest, $parAgence[$agence], $langue, 'Africa/Dakar')['paid_total']);
        $this->assertSame('100 000 F CFA et 1 000,00 €', $dire('Agence Almadies', 'fr'));
        $this->assertStringContainsString(' and ', $dire('Agence Almadies', 'en'));
        // Des euros seuls : le montant est en euros, sans « 0 F ».
        $this->assertSame('250,00 €', $dire('Agence Baobab', 'fr'));
        // Rien en retard : « 0 » dans la devise de l'agence.
        $this->assertSame(['amount' => '0.00', 'currency' => 'XOF'], $parAgence['Agence Baobab']['late_total']);
    }

    /** Le bien d'un AUTRE bailleur dans la même agence ne compte pas. */
    public function test_les_biens_d_un_autre_bailleur_ne_comptent_pas(): void
    {
        $this->activer($this->bailleur);
        $autre = User::factory()->create();
        OwnerProfile::query()->firstOrCreate(['user_id' => $autre->id, 'agency_id' => $this->agenceA->id]);
        $bienAutre = Property::factory()->create(['user_id' => $autre->id, 'agency_id' => $this->agenceA->id]);
        $this->encaisse($bienAutre, 999000, '2026-11-18 10:00:00');

        $this->artisan('owners:weekly-digest')->assertSuccessful();

        foreach ($this->resumes() as $params) {
            $this->assertSame(0, $params['paid_count']);
        }
        Notification::assertNotSentTo($autre, OwnerWeeklyDigestNotification::class);
    }

    /** Sans bien géré dans l'agence (ni bien, ou profil propriétaire inactif) : rien. */
    public function test_sans_bien_gere_rien(): void
    {
        $this->activer($this->bailleur);
        $this->bienA->delete();
        OwnerProfile::query()->where('user_id', $this->bailleur->id)->where('agency_id', $this->agenceB->id)->update(['status' => 'suspended']);

        $this->artisan('owners:weekly-digest')->assertSuccessful();

        Notification::assertNothingSent();
    }

    /** AC2 — sans activation, rien, pas même par e-mail ; la case `inapp` (toujours vraie) n'active pas. */
    public function test_ac2_non_active_rien_meme_par_email(): void
    {
        $this->activer($this->bailleur, PreferenceResolver::CHANNEL_INAPP);
        $this->activer($this->bailleur, PreferenceResolver::CHANNEL_EMAIL, false);

        $this->artisan('owners:weekly-digest')->assertSuccessful();

        Notification::assertNothingSent();
        $resolver = app(PreferenceResolver::class);
        $this->assertFalse($resolver->active($this->bailleur, PreferenceResolver::OWNER_WEEKLY_DIGEST));
        $this->assertFalse($resolver->defaultFor(PreferenceResolver::OWNER_WEEKLY_DIGEST, PreferenceResolver::CHANNEL_EMAIL));
        $this->assertSame([PreferenceResolver::CHANNEL_EMAIL, PreferenceResolver::CHANNEL_WHATSAPP], $resolver->channelsFor(PreferenceResolver::OWNER_WEEKLY_DIGEST));
    }

    /** AC2 — la case WhatsApp allumée active le résumé, même sans numéro vérifié : il part alors par e-mail. */
    public function test_la_case_whatsapp_active_et_le_resume_part_par_email(): void
    {
        $this->activer($this->bailleur, PreferenceResolver::CHANNEL_WHATSAPP);

        $this->artisan('owners:weekly-digest')->assertSuccessful();

        $this->assertCount(2, $this->resumes());
        $this->assertSame(['mail'], OwnerWeeklyDigest::query()->pluck('channel')->unique()->values()->all());
    }

    /** AC3 — le résumé part par e-mail seul : ni SMS, ni cloche. */
    public function test_ac3_email_jamais_sms_ni_cloche(): void
    {
        $this->activer($this->bailleur);

        $this->artisan('owners:weekly-digest')->assertSuccessful();

        Notification::assertSentTo($this->bailleur, OwnerWeeklyDigestNotification::class, fn ($n, array $canaux) => $canaux === ['mail']);
        $this->assertDatabaseCount('app_notifications', 0);
        $mail = (new OwnerWeeklyDigestNotification(['agency' => 'Agence Almadies', 'paid_count' => 1, 'paid_total' => ['amount' => '100000.00', 'currency' => 'XOF'],
            'late_count' => 0, 'late_total' => ['amount' => '0.00', 'currency' => 'XOF'], 'maintenance_opened' => 0, 'maintenance_closed' => 0, 'visits' => 2]))
            ->toMail($this->bailleur);
        $this->assertStringContainsString('Agence Almadies', $mail->subject);
    }

    /**
     * Le FAUX pilote du pont (`Tests\\Support\\Pont\\FauxCanal`), branché par la configuration comme tout pilote
     * (`messagerie.canaux`, `messagerie.repli`), et résolu par le vrai registre : aucune doublure du contrat.
     */
    private function brancherLeFauxPilote(bool $gabarits): void
    {
        FauxCanal::remettreAZero();
        FauxCanal::$gabarits = $gabarits;
        config()->set('messagerie.canaux.'.FauxCanal::NOM, ['actif' => true, 'pilote' => FauxCanal::class]);
        config()->set('messagerie.repli', [FauxCanal::NOM, 'sms']);
        $this->bailleur->forceFill(['phone' => '+221770000001', 'phone_verified_at' => now()])->save();
    }

    /**
     * AC3 — WhatsApp quand c'est possible : le gabarit part par le pilote de l'ordre de repli, un relais `digest` par
     * agence, pas d'e-mail ; jamais un texte libre. La clé demandée au pilote est CELLE du registre des gabarits : une
     * clé qui diverge de `notification_templates.event` rougit ici.
     */
    public function test_ac3_le_gabarit_part_par_le_pilote_configure_sous_la_cle_du_registre(): void
    {
        $this->activer($this->bailleur, PreferenceResolver::CHANNEL_WHATSAPP);
        $this->activer($this->bailleur, PreferenceResolver::CHANNEL_EMAIL);
        $this->brancherLeFauxPilote(gabarits: true);

        $this->artisan('owners:weekly-digest')->assertSuccessful();

        Notification::assertNothingSent();
        $this->assertCount(2, FauxCanal::$envois);
        foreach (FauxCanal::$envois as $envoi) {
            $this->assertSame('template', $envoi['forme']);
            $this->assertSame('+221770000001', $envoi['telephone']);
            // La clé du pilote désigne une ligne du registre, dans les deux langues, avec autant de variables.
            foreach (['fr', 'en'] as $langue) {
                $gabarit = NotificationTemplate::query()->where('channel', 'whatsapp')->where('event', $envoi['gabarit'])->where('locale', $langue)->first();
                $this->assertNotNull($gabarit, "aucun gabarit « {$envoi['gabarit']} » ({$langue}) au registre");
                $this->assertCount(count($gabarit->meta_variables), $envoi['variables']);
            }
        }
        $relais = MessageRelay::query()->where('purpose', MessageRelay::PURPOSE_DIGEST)->get();
        $this->assertSame([$this->agenceA->id, $this->agenceB->id], $relais->pluck('agency_id')->map(fn ($a) => (int) $a)->sort()->values()->all());
        $this->assertSame([FauxCanal::NOM], $relais->pluck('channel')->unique()->values()->all());
        $this->assertSame([$this->bailleur->id], $relais->pluck('user_id')->map(fn ($u) => (int) $u)->unique()->values()->all());
        $this->assertNull($relais->first()->conversation_id);
    }

    /** AC3 — sans gabarit (pilote sans la capacité, puis le SMS qui n'en porte aucun) : l'e-mail, jamais le SMS. */
    public function test_ac3_sans_gabarit_l_email_jamais_le_sms(): void
    {
        $this->activer($this->bailleur, PreferenceResolver::CHANNEL_WHATSAPP);
        $this->brancherLeFauxPilote(gabarits: false);

        $this->artisan('owners:weekly-digest')->assertSuccessful();

        $this->assertCount(2, $this->resumes());
        Notification::assertSentTo($this->bailleur, OwnerWeeklyDigestNotification::class, fn ($n, array $canaux) => $canaux === ['mail']);
        $this->assertSame([], FauxCanal::$envois);
        $this->assertSame(0, MessageRelay::query()->count());
    }

    /**
     * De bout en bout, par le VRAI pilote du pont (`config('messagerie.canaux')`, transport `log`) : le gabarit du
     * registre, une fois approuvé, part ; non approuvé (l'état de la migration), l'e-mail suit.
     */
    public function test_ac3_par_le_pilote_configure_gabarit_approuve_sinon_email(): void
    {
        config()->set('whatsapp.default_driver', 'log');
        Integration::factory()->create([
            'provider' => 'whatsapp_cloud', 'agency_id' => null, 'is_active' => true,
            'credentials' => ['phone_number_id' => 'PNID-PLATEFORME', 'access_token' => 'jeton-de-test'],
        ]);
        $this->bailleur->forceFill(['phone' => '+221770000001', 'phone_verified_at' => now()])->save();
        $this->activer($this->bailleur, PreferenceResolver::CHANNEL_WHATSAPP);
        $this->assertSame(2, NotificationTemplate::query()->where('meta_template_name', 'resume_hebdo_bailleur')->where('meta_status', NotificationTemplate::META_STATUS_PENDING)->count());

        // Non approuvé : l'e-mail.
        $this->artisan('owners:weekly-digest')->assertSuccessful();
        $this->assertCount(2, $this->resumes());
        $this->assertSame(0, MessageRelay::query()->count());

        // Approuvé, la semaine suivante : le gabarit, par le pilote, et ses relais `digest`.
        NotificationTemplate::query()->where('meta_template_name', 'resume_hebdo_bailleur')->update(['meta_status' => NotificationTemplate::META_STATUS_APPROVED]);
        Notification::fake();
        Carbon::setTestNow(Carbon::parse('2026-11-30 09:00:00', 'Africa/Dakar'));
        $this->artisan('owners:weekly-digest')->assertSuccessful();

        Notification::assertNothingSent();
        $relais = MessageRelay::query()->where('purpose', MessageRelay::PURPOSE_DIGEST)->get();
        $this->assertCount(2, $relais);
        $this->assertSame(['whatsapp'], $relais->pluck('channel')->unique()->values()->all());
        $this->assertSame(['resume_hebdo_bailleur'], $relais->pluck('template')->unique()->values()->all());
        $this->assertTrue($relais->every(fn (MessageRelay $r) => str_starts_with((string) $r->provider_message_id, 'wamid.log_')));
        $this->assertSame(['whatsapp'], OwnerWeeklyDigest::query()->where('week', '2026-W48')->pluck('channel')->unique()->values()->all());
    }

    /** AC4 — relancée la même semaine, la commande n'envoie rien de plus. */
    public function test_ac4_idempotente_par_semaine(): void
    {
        $this->activer($this->bailleur);

        $this->artisan('owners:weekly-digest')->assertSuccessful();
        $this->artisan('owners:weekly-digest')->assertSuccessful();

        $this->assertCount(2, $this->resumes());
        $this->assertSame(2, OwnerWeeklyDigest::query()->where('week', '2026-W47')->count());
    }

    /** La semaine écoulée, en heure de Dakar : lundi 00:00 compris, lundi suivant 00:00 exclu. */
    public function test_bornes_de_la_semaine(): void
    {
        $this->activer($this->bailleur);
        $this->encaisse($this->bienA, 1000, '2026-11-15 23:59:59'); // dimanche d'avant : hors
        $this->encaisse($this->bienA, 2000, '2026-11-16 00:00:00'); // lundi 00:00 : dedans
        $this->encaisse($this->bienA, 4000, '2026-11-22 23:59:59'); // dimanche 23:59 : dedans
        $this->encaisse($this->bienA, 8000, '2026-11-23 00:00:00'); // ce lundi : hors

        $this->artisan('owners:weekly-digest')->assertSuccessful();

        $a = collect($this->resumes())->firstWhere('agency', 'Agence Almadies');
        $this->assertSame(2, $a['paid_count']);
        $this->assertSame('6000.00', $a['paid_total']['amount']);
    }

    /**
     * TCK-3623 (P299.05) — un loyer dû le vendredi 20, reçu le samedi 21, saisi le lundi 23 après le résumé : dit en retard
     * ce lundi-là, reçu dans le résumé du 30, et plus jamais ensuite.
     */
    public function test_un_loyer_saisi_apres_le_lundi_est_dit_recu_une_fois_et_une_seule(): void
    {
        $this->activer($this->bailleur);
        $this->bienB->delete();
        $bail = Lease::factory()->create([
            'property_id' => $this->bienA->id, 'agency_id' => $this->agenceA->id, 'landlord_id' => $this->bailleur->id, 'status' => LeaseStatus::Active,
        ]);
        $loyer = LeasePayment::factory()->create([
            'lease_id' => $bail->id, 'amount' => 300_000, 'status' => PaymentStatus::Pending, 'due_date' => '2026-11-20', 'paid_at' => null,
        ]);
        $this->artisan('owners:weekly-digest')->assertSuccessful();

        Carbon::setTestNow(Carbon::parse('2026-11-23 14:00:00', 'Africa/Dakar'));
        $this->actingAs(User::factory()->withAgentProfile($this->agenceA)->create(), 'sanctum')
            ->postJson("/api/lease-payments/{$loyer->id}/mark-paid", ['payment_method' => 'cash', 'paid_at' => '2026-11-21'])
            ->assertOk();
        foreach (['2026-11-30', '2026-12-07'] as $lundi) {
            Carbon::setTestNow(Carbon::parse("{$lundi} 09:00:00", 'Africa/Dakar'));
            $this->artisan('owners:weekly-digest')->assertSuccessful();
        }

        $this->assertSame([[0, 1], [1, 0], [0, 0]], array_map(fn (array $p): array => [$p['paid_count'], $p['late_count']], $this->resumes()));
        $this->assertSame('300000.00', $this->resumes()[1]['paid_total']['amount']);
    }

    /** Une semaine sans rien : le résumé part quand même (« rien à signaler »). */
    public function test_semaine_sans_rien_part_quand_meme(): void
    {
        $this->activer($this->bailleur);

        $this->artisan('owners:weekly-digest')->assertSuccessful();

        $this->assertCount(2, $this->resumes());
    }

    /** @return array<string, array{string}> */
    public static function canauxDuResume(): array
    {
        return ['par WhatsApp' => [PreferenceResolver::CHANNEL_WHATSAPP], 'par e-mail' => [PreferenceResolver::CHANNEL_EMAIL]];
    }

    /**
     * TCK-3169 (P263.03) — un bailleur bloqué ne reçoit rien et sa semaine n'est pas réservée : débloqué le même
     * lundi, il est le témoin actif, et le résumé part.
     */
    #[DataProvider('canauxDuResume')]
    public function test_un_bailleur_bloque_ne_recoit_rien_et_sa_semaine_reste_libre(string $case): void
    {
        $this->activer($this->bailleur, $case);
        $this->brancherLeFauxPilote(gabarits: true);
        $this->bailleur->forceFill(['status' => UserStatus::Blocked])->save();

        $this->artisan('owners:weekly-digest')->assertSuccessful();

        $this->assertSame([], FauxCanal::$envois);
        Notification::assertNothingSent();
        $this->assertSame(0, OwnerWeeklyDigest::query()->count(), 'aucune trace d’envoi');

        $this->bailleur->forceFill(['status' => UserStatus::Active])->save();
        $this->artisan('owners:weekly-digest')->assertSuccessful();

        $case === PreferenceResolver::CHANNEL_WHATSAPP
            ? $this->assertCount(2, FauxCanal::$envois)
            : $this->assertCount(2, $this->resumes());
        $this->assertSame(2, OwnerWeeklyDigest::query()->whereNotNull('sent_at')->count());
    }

    /** P324.07 (TCK-3762) — une caution est détenue : ni « encaissée », ni « en retard » au résumé des loyers. */
    public function test_la_caution_ne_compte_ni_encaissee_ni_en_retard(): void
    {
        $this->activer($this->bailleur);
        $this->encaisse($this->bienA, 100000, '2026-11-18 10:00:00');
        $bail = Lease::query()->where('property_id', $this->bienA->id)->sole();
        $caution = ['lease_id' => $bail->id, 'payment_type' => LeasePaymentType::Deposit, 'amount' => 400000, 'currency' => 'XOF'];
        LeasePayment::factory()->create($caution + ['status' => PaymentStatus::Paid, 'paid_at' => Carbon::parse('2026-11-18 11:00:00', 'Africa/Dakar')]);
        LeasePayment::factory()->create($caution + ['status' => PaymentStatus::Pending, 'due_date' => '2026-11-17']);

        $this->artisan('owners:weekly-digest')->assertSuccessful();

        $resume = collect($this->resumes())->keyBy('agency')['Agence Almadies'];
        $this->assertSame([1, '100000.00', 0, '0.00'], [
            $resume['paid_count'], $resume['paid_total']['amount'], $resume['late_count'], $resume['late_total']['amount'],
        ]);
    }
}
