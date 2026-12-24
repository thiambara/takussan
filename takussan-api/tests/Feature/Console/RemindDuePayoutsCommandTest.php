<?php

namespace Tests\Feature\Console;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Payout;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use App\Notifications\CodedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

/**
 * TCK-594 (AC20) — un reversement programmé échu se rappelle à son émetteur, une fois.
 */
class RemindDuePayoutsCommandTest extends TestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private function payout(User $issuer, PayoutStatus $status, string $scheduledAt, ?Agency $agency = null): Payout
    {
        $agency ??= $this->moneyAgency();

        return Payout::factory()->create([
            'agency_id' => $agency->id,
            'landlord_id' => $this->landlordOf($agency)->id,
            'issued_by_id' => $issuer->id,
            'status' => $status,
            'scheduled_at' => $scheduledAt,
            'metadata' => null,
        ]);
    }

    public function test_ac20_each_due_payout_reminds_its_issuer_once(): void
    {
        Notification::fake();
        // TCK-1706 — des émetteurs ACTIFS de l'agence du reversement : un émetteur sans profil y
        // cède désormais le rappel aux détenteurs de `payouts.create`.
        $agency = $this->moneyAgency();
        $scheduledIssuer = $this->agencyAgent($agency);
        $pendingIssuer = $this->agencyAgent($agency);
        $quiet = $this->agencyAgent($agency);

        $this->payout($scheduledIssuer, PayoutStatus::Scheduled, now()->subDay()->toDateTimeString(), $agency);
        $this->payout($pendingIssuer, PayoutStatus::Pending, now()->subDay()->toDateTimeString(), $agency);
        $this->payout($quiet, PayoutStatus::Scheduled, now()->addDay()->toDateTimeString(), $agency);
        $this->payout($quiet, PayoutStatus::Completed, now()->subDay()->toDateTimeString(), $agency);

        $this->artisan('payouts:remind-due')->assertSuccessful();

        Notification::assertSentToTimes($scheduledIssuer, CodedNotification::class, 1);
        Notification::assertSentToTimes($pendingIssuer, CodedNotification::class, 1);
        Notification::assertNotSentTo($quiet, CodedNotification::class);
        Notification::assertCount(2);

        $this->artisan('payouts:remind-due')->assertSuccessful();

        Notification::assertCount(2);
    }

    /**
     * TCK-1467 (P161.01) — la cible suit le destinataire : `/app/agency/finances` est fermée à qui
     * n'est pas admin de l'agence ; l'agent qui a programmé le reversement est mené à l'onglet des
     * reversements de `/app/payments`, où il l'a émis.
     */
    public function test_la_cible_du_rappel_suit_l_emetteur(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $agent = $this->agencyAgent($agency);
        $admin = $this->agencyAdmin($agency);
        $hier = now()->subDay()->toDateTimeString();
        $this->payout($agent, PayoutStatus::Scheduled, $hier, $agency);
        $this->payout($admin, PayoutStatus::Scheduled, $hier, $agency);
        // Admin d'une AUTRE agence que celle du reversement : il n'en est pas le personnel, et le
        // rappel va aux détenteurs actifs de `payouts.create` de l'agence (TCK-1706).
        $ailleurs = $this->agencyAdmin($this->moneyAgency());
        $this->payout($ailleurs, PayoutStatus::Scheduled, $hier, $agency);

        $this->artisan('payouts:remind-due')->assertSuccessful();

        $chemin = function (User $user): ?string {
            $envoye = Notification::sent($user, CodedNotification::class)->first();

            return $envoye?->target['path'] ?? null;
        };
        $this->assertSame('/app/payments?tab=payouts', $chemin($agent));
        $this->assertSame('/app/agency/finances', $chemin($admin));
        $this->assertNull($chemin($ailleurs));
        Notification::assertSentToTimes($agent, CodedNotification::class, 2);
        Notification::assertSentToTimes($admin, CodedNotification::class, 2);
        foreach (Notification::sent($agent, CodedNotification::class) as $envoye) {
            $this->assertSame('/app/payments?tab=payouts', $envoye->target['path']);
        }
    }

    /**
     * TCK-1706 (P126.03) — le rappel n'allait qu'à `User::find($payout->issued_by_id)`, sans juger
     * son profil : un émetteur suspendu le recevait seul, et l'équipe active n'en savait rien. Un
     * émetteur qui n'est plus personnel actif tenant `payouts.create` cède le rappel aux détenteurs
     * actifs de la capacité dans l'agence du reversement.
     */
    public function test_un_emetteur_suspendu_cede_le_rappel_aux_detenteurs_actifs(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $suspendu = $this->agencyAgent($agency);
        AgentProfile::query()->where('user_id', $suspendu->id)->update(['status' => AgentProfileStatus::Suspended->value]);
        $admin = $this->agencyAdmin($agency);
        $collegue = $this->agencyAgent($agency);
        $this->payout($suspendu, PayoutStatus::Scheduled, now()->subDay()->toDateTimeString(), $agency);

        $this->artisan('payouts:remind-due')->assertSuccessful();

        Notification::assertNotSentTo($suspendu, CodedNotification::class);
        Notification::assertSentToTimes($admin, CodedNotification::class, 1);
        Notification::assertSentToTimes($collegue, CodedNotification::class, 1);
        Notification::assertCount(2);
    }

    /**
     * P293.05 (TCK-3453 ; ADR-0039, amendement du 2026-12-24) — un reversement resté trois jours à approuver se
     * rappelle à qui peut l'approuver ce jour-là, une fois par personne.
     */
    public function test_un_reversement_a_approuver_depuis_trois_jours_se_rappelle_une_fois_a_qui_peut_l_approuver(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $preparateur = $this->agencyAdmin($agency);
        $second = $this->agencyAdmin($agency);
        $agent = $this->agencyAgent($agency);
        $payout = $this->enAttente($agency, $preparateur, $this->landlordOf($agency));
        $payout->forceFill(['metadata' => ['trace' => 'gardée']])->save();

        $this->travelTo($payout->created_at->copy()->addDays(3)->subMinute());
        $this->artisan('payouts:remind-due')->assertSuccessful();
        Notification::assertNothingSent();

        $this->travelTo($payout->created_at->copy()->addDays(3));
        $this->artisan('payouts:remind-due')->assertSuccessful();
        $this->artisan('payouts:remind-due')->assertSuccessful();

        Notification::assertSentToTimes($second, CodedNotification::class, 1);
        Notification::assertCount(1);
        $avis = Notification::sent($second, CodedNotification::class)->first();
        $this->assertSame(NotificationCode::PayoutAwaitingApproval, $avis->code);
        $this->assertSame('/app/payments?tab=approvals', $avis->target['path']);
        $this->assertSame('gardée', $payout->fresh()->metadata['trace']);
        Notification::assertNotSentTo([$preparateur, $agent], CodedNotification::class);

        // Un approbateur nommé ensuite reçoit le sien ; le premier, rien de plus.
        $nouveau = $this->agencyAdmin($agency);
        $this->travel(1)->days();
        $this->artisan('payouts:remind-due')->assertSuccessful();
        $this->artisan('payouts:remind-due')->assertSuccessful();
        Notification::assertSentToTimes($nouveau, CodedNotification::class, 1);
        Notification::assertCount(2);
    }

    /** P293.05 — personne ne peut approuver ce jour-là : rien n'est marqué, et l'approbateur nommé ensuite est averti. */
    public function test_sans_approbateur_rien_n_est_marque_et_le_suivant_est_averti(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $preparateur = $this->agencyAdmin($agency);
        $bailleurAdmin = $this->agencyAdmin($agency);
        $payout = $this->enAttente($agency, $preparateur, $bailleurAdmin);
        $this->travelTo($payout->created_at->copy()->addDays(5));

        $this->artisan('payouts:remind-due')->assertSuccessful();
        Notification::assertNothingSent();
        $this->assertNull($payout->fresh()->metadata);

        $nomme = $this->agencyAdmin($agency);
        $this->artisan('payouts:remind-due')->assertSuccessful();
        Notification::assertSentToTimes($nomme, CodedNotification::class, 1);
        Notification::assertCount(1);
    }

    /** P293.05 — approuvé ou annulé entre-temps, le reversement ne se rappelle plus à approuver. */
    public function test_un_reversement_sorti_de_l_attente_ne_se_rappelle_plus_a_approuver(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $preparateur = $this->agencyAdmin($agency);
        $this->agencyAdmin($agency);
        foreach ([PayoutStatus::Pending, PayoutStatus::Cancelled] as $statut) {
            $this->enAttente($agency, $preparateur, $this->landlordOf($agency))->forceFill(['status' => $statut])->save();
        }
        $this->travel(10)->days();

        $this->artisan('payouts:remind-due')->assertSuccessful();
        Notification::assertNothingSent();
    }

    /** TCK-3465 (P283.04) — remis à approuver au paiement, un reversement ancien n'attend que depuis ce jour-là. */
    public function test_un_reversement_remis_a_approuver_se_rappelle_trois_jours_apres_sa_remise(): void
    {
        $agency = $this->moneyAgency();
        $approbateur = $this->agencyAdmin($agency);
        $payout = $this->enAttente($agency, $this->agencyAdmin($agency), $this->landlordOf($agency));
        Payout::query()->whereKey($payout->id)->update([
            'created_at' => now()->subDays(20),
            'metadata' => ['awaiting_approval_since' => now()->toDateTimeString()],
        ]);
        Notification::fake();

        $this->artisan('payouts:remind-due')->assertSuccessful();
        Notification::assertNothingSent();

        $this->travel(4)->days();
        $this->artisan('payouts:remind-due')->assertSuccessful();
        Notification::assertSentToTimes($approbateur, CodedNotification::class, 1);
    }

    private function enAttente(Agency $agency, User $preparateur, User $beneficiaire): Payout
    {
        return Payout::factory()->create([
            'agency_id' => $agency->id,
            'landlord_id' => $beneficiaire->id,
            'issued_by_id' => $preparateur->id,
            'status' => PayoutStatus::AwaitingApproval,
            'scheduled_at' => null,
            'metadata' => null,
        ])->refresh();
    }
}
