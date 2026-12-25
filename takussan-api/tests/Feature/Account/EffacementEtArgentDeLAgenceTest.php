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
use App\Models\Enums\PaymentStatus;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use App\Services\Account\AccountDeletionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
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
}
