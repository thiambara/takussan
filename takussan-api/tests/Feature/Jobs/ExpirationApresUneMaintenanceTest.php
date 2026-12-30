<?php

namespace Tests\Feature\Jobs;

use App\Jobs\Booking\ExpirePendingBookingsJob;
use App\Jobs\ExpireBookings;
use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\InvitationStatus;
use App\Models\Invitation;
use App\Models\MaintenanceWindow;
use App\Models\Property;
use App\Models\User;
use App\Services\Booking\BookingExpirationService;
use App\Services\Notifications\Sms\DeferredSmsGuard;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * TCK-3524 (P294.06, ADR-0147, points 1 et 2) — une demande de réservation et une invitation n'expirent pas pendant une
 * fenêtre qui refuse d'y répondre, et celle qui échoit pendant elle est repoussée de sa durée réelle.
 *
 * Tout échoit le 5 à 22 h 50 ; la fenêtre va de 22 h 10 à 02 h 10. Quatre heures à rendre : le nouveau terme est 02 h 50.
 */
class ExpirationApresUneMaintenanceTest extends TestCase
{
    use RefreshDatabase;

    private const TERME = '2026-12-06T02:50:00+00:00';

    private Agency $agence;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
        Mail::fake();
        $this->travelTo(Carbon::parse('2026-12-05 21:00:00'));
        $this->agence = Agency::factory()->create(['settings' => ['booking_pending_expiry_hours' => 48]]);
    }

    private function fenetre(string $mode, string $debut = '2026-12-05 22:10:00', string $fin = '2026-12-06 02:10:00', ?string $levee = null): void
    {
        MaintenanceWindow::query()->create([
            'starts_at' => $debut, 'ends_at' => $fin, 'mode' => $mode, 'severity' => 'critical', 'cancelled_at' => $levee,
            'messages' => ['fr' => 'Maintenance'], 'banner_lead_minutes' => 0, 'created_by_id' => User::factory()->create()->id,
        ]);
    }

    /** Une demande dont l'échéance est `$terme`, par le seuil de l'agence (48 h) ou par sa propre date. */
    private function demande(string $voie, string $terme = '2026-12-05 22:50:00'): Booking
    {
        $terme = Carbon::parse($terme);
        $agence = $voie === 'seuil' ? $this->agence : Agency::factory()->create(['settings' => ['booking_pending_expiry_hours' => 0]]);

        return Booking::factory()->create([
            'agency_id' => $agence->id,
            'property_id' => Property::factory()->create(['agency_id' => $agence->id])->id,
            'customer_id' => Customer::factory()->create(['agency_id' => $agence->id])->id,
            'status' => BookingStatus::Pending,
            'created_at' => $voie === 'seuil' ? $terme->copy()->subHours(48) : $terme->copy()->subDays(7),
            'expires_at' => $voie === 'seuil' ? $terme->copy()->addDays(5) : $terme,
            'start_date' => '2026-12-20', 'end_date' => '2026-12-25',
        ]);
    }

    private function invitation(string $terme = '2026-12-05 22:50:00'): Invitation
    {
        return Invitation::factory()->create(['agency_id' => $this->agence->id, 'role' => 'agent', 'expires_at' => $terme]);
    }

    /** Les trois tâches, à cette heure. */
    private function passageA(string $heure): void
    {
        $this->a($heure);
        app()->call([new ExpirePendingBookingsJob, 'handle']);
        app()->call([new ExpireBookings, 'handle']);
        $this->artisan('invitations:expire')->assertSuccessful();
    }

    private function a(string $heure): void
    {
        $this->travelTo(Carbon::parse($heure));
        Cache::flush();
    }

    private function confirmer(Booking $demande): TestResponse
    {
        $this->actingAsRole('agency_admin', ['agency_id' => $demande->agency_id]);

        return $this->postJson("/api/bookings/{$demande->id}/confirm");
    }

    private function accepter(Invitation $invitation): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson("/api/invitations/{$invitation->token}/accept", [
            'first_name' => 'Awa', 'last_name' => 'Ndiaye', 'password' => 'motdepasse-294-06', 'password_confirmation' => 'motdepasse-294-06',
        ]);
    }

    /** @return array<string, array{string, string}> */
    public static function demandes(): array
    {
        return [
            'seuil de l\'agence, lecture seule' => ['seuil', 'read_only'],
            'seuil de l\'agence, arrêt complet' => ['seuil', 'down'],
            'échéance propre, lecture seule' => ['propre', 'read_only'],
            'échéance propre, arrêt complet' => ['propre', 'down'],
        ];
    }

    /** @return array<string, array{string}> */
    public static function modes(): array
    {
        return ['lecture seule' => ['read_only'], 'arrêt complet' => ['down']];
    }

    #[DataProvider('demandes')]
    public function test_une_demande_echue_pendant_la_fenetre_se_confirme_juste_apres(string $voie, string $mode): void
    {
        $demande = $this->demande($voie);
        $this->fenetre($mode);

        $this->a('2026-12-05 22:15:00');
        $this->confirmer($demande)->assertStatus(503);
        $this->passageA('2026-12-05 23:15:00');
        $this->assertSame(BookingStatus::Pending, $demande->fresh()->status);

        // La fenêtre finie, la tâche repasse avant l'agence : le terme affiché est celui qui s'applique.
        $this->passageA('2026-12-06 02:15:00');
        $this->assertSame(self::TERME, app(BookingExpirationService::class)->responseDeadline($demande->fresh())?->format(DATE_ATOM));
        $this->confirmer($demande)->assertOk();
        $this->assertSame(BookingStatus::Confirmed, $demande->fresh()->status);
    }

    #[DataProvider('demandes')]
    public function test_sans_reponse_la_demande_expire_au_nouveau_terme(string $voie, string $mode): void
    {
        $demande = $this->demande($voie);
        $this->fenetre($mode);

        $this->passageA('2026-12-06 02:45:00');
        $this->assertSame(BookingStatus::Pending, $demande->fresh()->status);
        $this->passageA('2026-12-06 03:00:00');
        $this->assertSame(BookingStatus::Expired, $demande->fresh()->status);
        $this->assertSame($voie === 'seuil' ? 'auto' : 'deadline', $demande->fresh()->expiry_reason);
    }

    #[DataProvider('modes')]
    public function test_une_invitation_echue_pendant_la_fenetre_s_accepte_juste_apres(string $mode): void
    {
        $invitation = $this->invitation();
        $this->fenetre($mode);

        $this->a('2026-12-05 22:15:00');
        $this->accepter($invitation)->assertStatus(503);
        $this->passageA('2026-12-05 23:15:00');
        $this->passageA('2026-12-06 02:15:00');
        $this->assertSame(InvitationStatus::Sent, $invitation->fresh()->status);

        // Tout ce qui la lit dit la même chose : l'aperçu, la liste de l'agence, ce que « Tout effacer » efface.
        $this->getJson("/api/public/invitations/{$invitation->token}")->assertOk()->assertJsonPath('data.expires_at', self::TERME);
        $this->actingAsRole('agency_admin', ['agency_id' => $this->agence->id]);
        $this->getJson('/api/invitations?filter[expired]=0')->assertOk()
            ->assertJsonPath('data.0.id', $invitation->id)
            ->assertJsonPath('data.0.expires_at', self::TERME)
            ->assertJsonPath('data.0.is_expired', false);
        $this->getJson('/api/invitations?filter[expired]=1')->assertOk()->assertJsonCount(0, 'data');
        $this->deleteJson('/api/invitations/expired?filter[role]=agent')->assertOk()->assertExactJson(['deleted' => 0]);
        $this->assertTrue(Invitation::query()->pending()->whereKey($invitation->id)->exists());

        $this->accepter($invitation)->assertSuccessful();
        $this->assertSame(InvitationStatus::Accepted, $invitation->fresh()->status);
    }

    #[DataProvider('modes')]
    public function test_sans_reponse_l_invitation_expire_au_nouveau_terme(string $mode): void
    {
        $invitation = $this->invitation();
        $this->fenetre($mode);

        $this->passageA('2026-12-06 02:45:00');
        $this->assertSame(InvitationStatus::Sent, $invitation->fresh()->status);

        // Au-delà, elle est close avant même que la tâche la marque.
        $this->a('2026-12-06 02:55:00');
        $this->accepter($invitation)->assertStatus(410)->assertJsonPath('code', 'invitation.token_expired');
        $this->assertFalse(Invitation::query()->pending()->whereKey($invitation->id)->exists());
        $this->passageA('2026-12-06 03:00:00');
        $this->assertSame(InvitationStatus::Expired, $invitation->fresh()->status);
    }

    /** Le SMS d'invitation retenu pour la nuit part encore, puisque son lien sert encore. */
    public function test_le_sms_retenu_d_une_invitation_prolongee_part_encore(): void
    {
        $invitation = $this->invitation();
        $sms = DeferredSmsGuard::forInvitation($invitation);
        $this->fenetre('down');

        $this->a('2026-12-06 02:15:00');
        $this->assertTrue(app(DeferredSmsGuard::class)->stillValid($sms));
        $this->a('2026-12-06 02:55:00');
        $this->assertFalse(app(DeferredSmsGuard::class)->stillValid($sms));
    }

    public function test_une_invitation_revoquee_le_reste(): void
    {
        $invitation = $this->invitation();
        $invitation->forceFill(['status' => InvitationStatus::Revoked, 'revoked_at' => now()])->save();
        $this->fenetre('read_only');

        $this->passageA('2026-12-06 02:15:00');
        $this->accepter($invitation)->assertStatus(410)->assertJsonPath('code', 'invitation.token_revoked');
        $this->assertSame(InvitationStatus::Revoked, $invitation->fresh()->status);
    }

    /** Échu avant la fenêtre : rien n'expire pendant elle, et rien n'est rendu après. */
    public function test_ce_qui_etait_echu_avant_la_fenetre_attend_sa_fin_sans_y_gagner(): void
    {
        $avant = '2026-12-05 22:05:00';
        [$seuil, $propre, $invitation] = [$this->demande('seuil', $avant), $this->demande('propre', $avant), $this->invitation($avant)];
        $this->fenetre('down');

        $this->passageA('2026-12-05 23:15:00');
        $this->assertSame(BookingStatus::Pending, $seuil->fresh()->status);
        $this->assertSame(BookingStatus::Pending, $propre->fresh()->status);
        $this->assertSame(InvitationStatus::Sent, $invitation->fresh()->status);

        $this->passageA('2026-12-06 02:15:00');
        $this->assertSame(BookingStatus::Expired, $seuil->fresh()->status);
        $this->assertSame(BookingStatus::Expired, $propre->fresh()->status);
        $this->assertSame(InvitationStatus::Expired, $invitation->fresh()->status);
    }

    /** @return array<string, array{?array{string, string, string, ?string}}> */
    public static function sansEffet(): array
    {
        return [
            'aucune fenêtre' => [null],
            'simple bandeau' => [['banner', '2026-12-05 22:10:00', '2026-12-06 02:10:00', null]],
            'annulée avant son début' => [['down', '2026-12-05 22:10:00', '2026-12-06 02:10:00', '2026-12-05 21:30:00']],
            'levée avant l\'échéance' => [['down', '2026-12-05 22:10:00', '2026-12-06 02:10:00', '2026-12-05 22:40:00']],
        ];
    }

    /** @param  ?array{string, string, string, ?string}  $fenetre */
    #[DataProvider('sansEffet')]
    public function test_ce_qui_ne_rend_rien(?array $fenetre): void
    {
        [$seuil, $propre, $invitation] = [$this->demande('seuil'), $this->demande('propre'), $this->invitation()];
        if ($fenetre !== null) {
            $this->fenetre(...$fenetre);
        }

        $this->passageA('2026-12-05 23:00:00');
        $this->assertSame(BookingStatus::Expired, $seuil->fresh()->status);
        $this->assertSame(BookingStatus::Expired, $propre->fresh()->status);
        $this->assertSame(InvitationStatus::Expired, $invitation->fresh()->status);
    }

    /** Levée à 23 h 10, la fenêtre a duré une heure : le terme est 23 h 50. */
    public function test_une_fenetre_levee_plus_tot_ne_rend_que_sa_duree_reelle(): void
    {
        [$seuil, $propre, $invitation] = [$this->demande('seuil'), $this->demande('propre'), $this->invitation()];
        $this->fenetre('read_only', levee: '2026-12-05 23:10:00');

        $this->passageA('2026-12-05 23:45:00');
        $this->assertSame([BookingStatus::Pending, BookingStatus::Pending], [$seuil->fresh()->status, $propre->fresh()->status]);
        $this->assertSame(InvitationStatus::Sent, $invitation->fresh()->status);
        $this->passageA('2026-12-06 00:00:00');
        $this->assertSame([BookingStatus::Expired, BookingStatus::Expired], [$seuil->fresh()->status, $propre->fresh()->status]);
        $this->assertSame(InvitationStatus::Expired, $invitation->fresh()->status);
    }

    /** Les lignes que la base dit échues sont celles dont le terme calculé est passé, fenêtres enchaînées comprises. */
    public function test_la_requete_et_le_calcul_disent_la_meme_chose(): void
    {
        $this->fenetre('down', '2026-12-05 08:00:00', '2026-12-05 10:00:00');
        $this->fenetre('read_only', '2026-12-05 11:00:00', '2026-12-05 12:30:00');
        $this->fenetre('down', '2026-12-05 13:00:00', '2026-12-05 18:00:00', '2026-12-05 13:20:00');
        $this->fenetre('read_only', '2026-12-05 13:10:00', '2026-12-05 14:30:00');
        $emetteur = User::factory()->create()->id;
        for ($t = Carbon::parse('2026-12-05 07:00:00'); $t < Carbon::parse('2026-12-05 17:00:00'); $t = $t->copy()->addMinutes(5)) {
            Invitation::factory()->create(['agency_id' => $this->agence->id, 'invited_by' => $emetteur, 'expires_at' => $t]);
        }

        $prolongees = 0;
        foreach (['09:00', '10:40', '12:05', '13:15', '14:31', '15:10', '16:00'] as $heure) {
            $this->a("2026-12-05 {$heure}:00");
            $toutes = Invitation::query()->orderBy('id')->get();
            $echues = $toutes->filter(fn (Invitation $i): bool => $i->terme() <= now());
            $prolongees += $toutes->filter(fn (Invitation $i): bool => $i->expires_at <= now() && $i->terme() > now())->count();

            $this->assertSame($echues->values()->modelKeys(), Invitation::query()->expired()->orderBy('id')->pluck('id')->all(), $heure);
            $this->assertSame($toutes->diff($echues)->values()->modelKeys(), Invitation::query()->pending()->orderBy('id')->pluck('id')->all(), $heure);
        }
        $this->assertGreaterThan(50, $prolongees);
    }
}
