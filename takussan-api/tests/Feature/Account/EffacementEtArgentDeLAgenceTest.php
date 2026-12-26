<?php

namespace Tests\Feature\Account;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Enums\UserStatus;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use App\Services\Account\AccountDeletionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Support\FabriqueDemandesEtVisites;

/**
 * P318.01 (TCK-3726) et P318.02 (TCK-3728) ; ADR-0048, amendement du 2026-12-25, point 3 — l'argent que détient l'agence
 * quand son seul administrateur efface son compte : ce qu'elle lui doit à lui ne le retient pas, ce qu'elle doit à un
 * tiers le retient, et ce tiers est nommé.
 */
class EffacementEtArgentDeLAgenceTest extends ApiTestCase
{
    use BuildsMoneyOut;
    use FabriqueDemandesEtVisites;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
    }

    /** @return array{0: Agency, 1: User} */
    private function agenceDUnSeul(AgencyKind $kind = AgencyKind::Standard): array
    {
        $agence = $this->moneyAgency(['kind' => $kind, 'status' => AgencyStatus::Active]);
        $admin = $this->personnel($agence, 'agency_admin');
        $agence->forceFill(['primary_admin_id' => $admin->id])->save();

        return [$agence, $admin];
    }

    /** Un bail clos et son loyer encaissé, sur un bien au nom de `$titulaire`. */
    private function loyerEncaisse(Agency $agence, User $titulaire): void
    {
        $bail = $this->leaseOf($agence, $titulaire);
        $bail->forceFill(['status' => LeaseStatus::Terminated])->save();
        $this->leasePayment($bail, 150_000);
    }

    private function sejourEncaisse(Agency $agence, User $titulaire): void
    {
        $sejour = Booking::factory()->create([
            'property_id' => $this->bienDe($agence, $titulaire)->id,
            'agency_id' => $agence->id,
            'created_by_id' => $this->client()->id,
            'status' => BookingStatus::Completed,
        ]);
        BookingPayment::factory()->create([
            'booking_id' => $sejour->id, 'amount' => 80_000, 'payment_type' => BookingPaymentType::Advance,
            'status' => PaymentStatus::Paid, 'paid_at' => now()->subDay(),
        ]);
    }

    /** @return list<array{type: string, id: int, reference: ?string, label: string}> */
    private function obligations(User $user): array
    {
        return app(AccountDeletionService::class)->collectOpenObligations($user->fresh());
    }

    /** @return iterable<string, array{AgencyKind, bool, string}> */
    public static function hotesSeuls(): iterable
    {
        foreach (['loyerEncaisse', 'sejourEncaisse'] as $piece) {
            yield "espace individuel, avec profil de bailleur, {$piece}" => [AgencyKind::Individual, true, $piece];
            yield "espace individuel, sans profil de bailleur, {$piece}" => [AgencyKind::Individual, false, $piece];
            yield "agence standard à un administrateur, {$piece}" => [AgencyKind::Standard, false, $piece];
        }
    }

    #[DataProvider('hotesSeuls')]
    public function test_ce_que_l_agence_doit_a_son_seul_administrateur_ne_le_retient_pas(AgencyKind $kind, bool $bailleur, string $piece): void
    {
        [$agence, $admin] = $this->agenceDUnSeul($kind);
        if ($bailleur) {
            OwnerProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $agence->id]);
        }
        $this->{$piece}($agence, $admin);

        $this->assertSame([], $this->obligations($admin));
        app(AccountDeletionService::class)->requestDeletion($admin->fresh());
        $this->assertNotNull($admin->fresh()->deletion_requested_at);
    }

    public function test_un_bailleur_sans_role_d_administrateur_reste_retenu(): void
    {
        [$agence, $admin] = $this->agenceDUnSeul();
        $bailleur = $this->bailleur($agence);
        $this->loyerEncaisse($agence, $bailleur);

        $this->assertSame(['payout_due'], array_column($this->obligations($bailleur), 'type'));

        // Même quand plus personne n'est dans l'agence : il n'en est pas l'administrateur.
        $admin->agencyAdminProfiles()->delete();
        $this->assertSame(['payout_due'], array_column($this->obligations($bailleur), 'type'));
    }

    public function test_un_administrateur_qui_a_un_autre_membre_actif_reste_retenu(): void
    {
        [$agence, $admin] = $this->agenceDUnSeul();
        $this->personnel($agence, 'agency_admin');
        $this->loyerEncaisse($agence, $admin);

        $this->assertSame(['payout_due'], array_column($this->obligations($admin), 'type'));
    }

    private function demander(User $user): TestResponse
    {
        $user->forceFill(['password' => 'correct-horse'])->save();

        return $this->actingAsApi($user->fresh())
            ->postJson('/api/auth/me/deletion-request', ['password' => 'correct-horse', 'reason_code' => 'privacy'], ['Accept-Language' => 'fr']);
    }

    /** P318.02 — le bailleur dont le loyer attend est nommé ; reversé, la demande passe. */
    #[DataProvider('pieces')]
    public function test_l_argent_du_a_un_bailleur_retient_la_demande_et_le_nomme(string $piece): void
    {
        [$agence, $admin] = $this->agenceDUnSeul();
        $bailleur = $this->bailleur($agence, ['first_name' => 'Awa', 'last_name' => 'Ndoye']);
        $this->bailleur($agence, ['first_name' => 'Sans', 'last_name' => 'Créance']);
        $this->{$piece}($agence, $bailleur);

        $attendue = ['type' => 'third_party_payout_due', 'id' => $bailleur->id, 'reference' => null,
            'label' => __('account.deletion.obligations.third_party_payout_due', ['agency' => $agence->name, 'name' => 'Awa Ndoye'], 'fr')];
        $this->assertStringContainsString('Awa Ndoye', $attendue['label']);
        $this->demander($admin)->assertStatus(422)->assertJsonPath('obligations', [$attendue]);

        // Préparé, l'argent n'est pas encore parti ; versé, il ne retient plus rien.
        $reversement = Payout::factory()->create(['agency_id' => $agence->id, 'landlord_id' => $bailleur->id, 'status' => PayoutStatus::Pending, 'lease_id' => null, 'booking_id' => null]);
        $reversement->leasePayments()->attach(LeasePayment::query()->where('status', PaymentStatus::Paid)->pluck('id'));
        $reversement->bookingPayments()->attach(BookingPayment::query()->pluck('id'));
        $enCours = $this->obligations($admin);
        $this->assertSame([['third_party_payout', $reversement->id]], array_map(fn (array $o) => [$o['type'], $o['id']], $enCours));
        $this->assertStringContainsString('Awa Ndoye', $enCours[0]['label']);

        $reversement->forceFill(['status' => PayoutStatus::Completed])->save();
        $this->demander($admin)->assertStatus(202);
    }

    /** @return iterable<string, array{string}> */
    public static function pieces(): iterable
    {
        yield 'loyer' => ['loyerEncaisse'];
        yield 'séjour' => ['sejourEncaisse'];
    }

    public function test_une_caution_a_rendre_nomme_le_locataire(): void
    {
        [$agence, $admin] = $this->agenceDUnSeul();
        $bail = $this->leaseOf($agence, $this->bailleur($agence));
        $bail->forceFill(['status' => LeaseStatus::Terminated])->save();
        $bail->tenant->forceFill(['first_name' => 'Modou', 'last_name' => 'Fall'])->save();
        Payout::factory()->create(['agency_id' => $agence->id, 'landlord_id' => $bail->landlord_id, 'lease_id' => $bail->id,
            'booking_id' => null, 'payee_role' => PayeeRole::Tenant, 'status' => PayoutStatus::Pending]);

        $this->assertStringContainsString('Modou Fall', $this->obligations($admin)[0]['label']);
    }

    public function test_une_agence_qui_ne_ferme_pas_ne_retient_pas_son_administrateur(): void
    {
        [$agence, $admin] = $this->agenceDUnSeul();
        $this->loyerEncaisse($agence, $this->bailleur($agence));

        $collegue = $this->personnel($agence, 'agency_admin');
        $this->assertSame([], $this->obligations($admin));

        $collegue->agencyAdminProfiles()->delete();
        $agence->forceFill(['status' => AgencyStatus::Suspended])->save();
        $this->assertSame([], $this->obligations($admin));
    }

    /**
     * P345.06 (TCK-3983 ; ADR-0048, amendement du 2026-12-26, point 4) — effacé par la plateforme, l'administrateur que seul
     * un agent entoure ferme aussi son agence : le bailleur créancier retient l'effacement, comme quand il est seul.
     */
    public function test_la_plateforme_est_retenue_par_l_argent_du_a_un_tiers_meme_s_il_reste_un_agent(): void
    {
        [$agence, $admin] = $this->agenceDUnSeul();
        $bailleur = $this->bailleur($agence);
        $this->loyerEncaisse($agence, $bailleur);
        $parLaPlateforme = fn (): array => app(AccountDeletionService::class)->collectOpenObligations($admin->fresh(), parLaPlateforme: true);

        $seul = $parLaPlateforme();
        $this->assertSame([['third_party_payout_due', $bailleur->id]], array_map(fn (array $o) => [$o['type'], $o['id']], $seul));

        $this->personnel($agence);
        $this->assertSame($seul, $parLaPlateforme());

        // L'issue : un administrateur joignable. Bloqué, il ne prépare aucun reversement.
        $nomme = $this->personnel($agence, 'agency_admin');
        $this->assertSame([], $parLaPlateforme());
        $nomme->forceFill(['status' => UserStatus::Blocked])->save();
        $this->assertSame($seul, $parLaPlateforme());

        // Versé, il ne reste que la succession, qui ne retient pas la plateforme.
        LeasePayment::query()->update(['status' => PaymentStatus::Refunded]);
        $this->assertSame([], $parLaPlateforme());
        $this->assertSame(['agency_admin_succession'], array_column($this->obligations($admin), 'type'));
    }

    /** Un espace individuel ne reverse à aucun tiers (`payout.individual_third_party`) : l'obligation ne pourrait pas se lever. */
    public function test_l_hote_d_un_espace_individuel_n_est_pas_retenu_par_un_reversement_impossible(): void
    {
        [$agence, $admin] = $this->agenceDUnSeul(AgencyKind::Individual);
        $this->loyerEncaisse($agence, $this->bailleur($agence));

        $this->assertSame([], $this->obligations($admin));
    }

    /** Jugé à la demande : une somme encaissée pendant le délai ne retarde pas l'exécution. */
    public function test_l_execution_n_est_pas_retardee(): void
    {
        [$agence, $admin] = $this->agenceDUnSeul();
        $demande = app(AccountDeletionService::class)->requestDeletion($admin);
        $this->loyerEncaisse($agence, $this->bailleur($agence));

        app(AccountDeletionService::class)->executeDeletion($demande);

        $this->assertSoftDeleted('users', ['id' => $admin->id]);
        $this->assertSame(AgencyStatus::Inactive, $agence->fresh()->status);
    }
}
