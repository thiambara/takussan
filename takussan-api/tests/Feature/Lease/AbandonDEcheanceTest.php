<?php

namespace Tests\Feature\Lease;

use App\Jobs\SendLeasePaymentReminders;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\BankStatementLine;
use App\Models\Customer;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Account\AccountDeletionService;
use App\Services\Dashboard\CollectedPayments;
use App\Services\Payments\PaymentGatewayService;
use App\Services\Payout\PiecesNonReversees;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Activitylog\Models\Activity;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * P345.04 (TCK-3989 ; ADR-0039, amendement du 2026-12-26) — l'agence abandonne une échéance de loyer jamais encaissée :
 * annulée, sans encaissement. Avant, seul un paiement noté à tort la fermait, et il entrait dans le reversement.
 */
class AbandonDEcheanceTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private const MOTIF = 'Locataire bloqué pour fraude, dette irrécouvrable.';

    private Agency $agence;

    private User $admin;

    private User $bailleur;

    private User $locataire;

    private Lease $bail;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->agence = Agency::factory()->create();
        $this->admin = $this->agencyAdmin($this->agence);
        $this->bailleur = User::factory()->create();
        $this->locataire = User::factory()->create();
        $this->bail = Lease::factory()->create([
            'property_id' => Property::factory()->create(['user_id' => $this->bailleur->id, 'agency_id' => $this->agence->id])->id,
            'landlord_id' => $this->bailleur->id,
            'agency_id' => $this->agence->id,
            'tenant_id' => Customer::factory()->create(['agency_id' => $this->agence->id, 'user_id' => $this->locataire->id, 'first_name' => 'Awa', 'last_name' => 'Diop'])->id,
            'status' => LeaseStatus::Terminated,
        ]);
    }

    /** @param  array<string, mixed>  $champs */
    private function echeance(PaymentStatus $statut = PaymentStatus::Late, array $champs = []): LeasePayment
    {
        return LeasePayment::factory()->create([
            'lease_id' => $this->bail->id,
            'payer_id' => $this->bail->tenant_id,
            'payment_type' => LeasePaymentType::Rent,
            'status' => $statut,
            'amount' => 150_000,
            'due_date' => now()->subDays(20)->toDateString(),
            'paid_at' => $statut === PaymentStatus::Paid ? now() : null,
            ...$champs,
        ]);
    }

    private function abandonner(LeasePayment $echeance, ?User $par = null, array $corps = ['reason' => self::MOTIF])
    {
        return $this->actingAsApi($par ?? $this->admin)->postJson("/api/lease-payments/{$echeance->id}/write-off", $corps);
    }

    /** @return iterable<string, array{PaymentStatus, LeasePaymentType}> */
    public static function abandonnables(): iterable
    {
        yield 'loyer en retard' => [PaymentStatus::Late, LeasePaymentType::Rent];
        yield 'loyer en attente' => [PaymentStatus::Pending, LeasePaymentType::Rent];
        yield 'charges appelées avec le loyer' => [PaymentStatus::Pending, LeasePaymentType::Charges];
    }

    #[DataProvider('abandonnables')]
    public function test_l_echeance_abandonnee_n_est_plus_due_a_personne(PaymentStatus $statut, LeasePaymentType $type): void
    {
        $echeance = $this->echeance($statut, ['payment_type' => $type, 'late_fee_amount' => 7_500]);
        $ligne = BankStatementLine::factory()->suggested(LeasePayment::class, $echeance->id)->create();
        $effacement = app(AccountDeletionService::class);
        $this->assertSame([$echeance->id], array_column($effacement->collectOpenObligations($this->locataire), 'id'));

        $this->abandonner($echeance)
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonPath('data.amount_due', 0)
            ->assertJsonPath('data.late_fee_outstanding', 0)
            ->assertJsonPath('data.paid_at', null);

        $this->assertSame([], $effacement->collectOpenObligations($this->locataire));
        $this->assertSame(0, CollectedPayments::leaseOwed()->count());
        $this->assertSame(0, SendLeasePaymentReminders::remindable()->count());
        $this->assertSame(0, app(PiecesNonReversees::class)->compte($this->bailleur, $this->agence->id));
        $this->assertNull($ligne->fresh()->matched_payment_id);

        $journal = Activity::query()->where('event', 'lease_payment_written_off')->sole();
        $this->assertSame([$this->admin->id, $echeance->id], [(int) $journal->causer_id, (int) $journal->subject_id]);
        $this->assertSame(self::MOTIF, $journal->properties['reason']);
        $this->assertSame($statut->value, $journal->properties['previous_status']);
    }

    public function test_le_locataire_et_le_bailleur_en_sont_avertis(): void
    {
        $echeance = $this->echeance();
        $this->abandonner($echeance)->assertOk();

        $auLocataire = AppNotification::query()->where('user_id', $this->locataire->id)->where('code', 'lease_payment.written_off')->sole();
        $this->assertSame($echeance->due_date->toDateString(), $auLocataire->params['due_date']);
        $this->assertSame(['amount' => '150000.00', 'currency' => 'XOF'], $auLocataire->params['amount']);
        $auBailleur = AppNotification::query()->where('user_id', $this->bailleur->id)->where('code', 'lease_payment.written_off_landlord')->sole();
        $this->assertSame('Awa Diop', $auBailleur->params['tenant']);
    }

    /** @return iterable<string, array{PaymentStatus, array<string, mixed>}> */
    public static function refusees(): iterable
    {
        yield 'payée' => [PaymentStatus::Paid, []];
        yield 'payée en partie' => [PaymentStatus::PartiallyPaid, ['metadata' => ['paid_amount' => 50_000]]];
        yield 'déjà annulée' => [PaymentStatus::Cancelled, []];
        yield 'pénalité encaissée' => [PaymentStatus::Late, ['late_fee_amount' => 7_500, 'late_fee_paid_at' => '2026-12-01 10:00:00']];
        yield 'caution' => [PaymentStatus::Pending, ['payment_type' => LeasePaymentType::Deposit]];
    }

    /** @param  array<string, mixed>  $champs */
    #[DataProvider('refusees')]
    public function test_une_echeance_encaissee_ou_close_ne_s_abandonne_pas(PaymentStatus $statut, array $champs): void
    {
        $echeance = $this->echeance($statut, $champs);

        $this->abandonner($echeance)->assertStatus(422)->assertJsonPath('code', 'lease_payment.cannot_write_off');
        $this->assertSame($statut, $echeance->fresh()->status);
        $this->assertFalse($this->droit($echeance));
    }

    public function test_un_paiement_en_ligne_ouvert_refuse_le_geste(): void
    {
        $echeance = $this->echeance(PaymentStatus::Late, ['metadata' => ['gateway' => [
            'provider' => 'wave', 'transaction_id' => 'txn_1', 'checkout_url' => 'https://pay.test/1', 'initiated_at' => now()->toIso8601String(),
        ]]]);
        $this->assertNotNull(app(PaymentGatewayService::class)->openCheckout($echeance));

        $this->abandonner($echeance)->assertStatus(409)->assertJsonPath('code', 'payment.checkout_in_progress');
        $this->assertSame(PaymentStatus::Late, $echeance->fresh()->status);

        $this->travel(2)->hours();
        $this->abandonner($echeance)->assertOk();
    }

    public function test_sans_motif_rien_n_est_abandonne(): void
    {
        $echeance = $this->echeance();
        $this->abandonner($echeance, corps: ['reason' => '  '])->assertStatus(422)->assertJsonValidationErrors('reason');
        $this->assertSame(PaymentStatus::Late, $echeance->fresh()->status);
    }

    public function test_seul_le_personnel_qui_tient_la_capacite_abandonne(): void
    {
        $echeance = $this->echeance();
        $refuses = [$this->agencyAgent($this->agence), $this->locataire, $this->bailleur, $this->agencyAdmin(Agency::factory()->create())];
        foreach ($refuses as $refuse) {
            // Sans motif : le refus ne dit pas ce que le corps devait porter.
            $this->abandonner($echeance, $refuse, [])->assertForbidden();
            $this->assertNotTrue($this->droit($echeance, $refuse));
        }
        $this->assertTrue($this->droit($echeance));

        $sans2fa = User::factory()->create(['two_factor_enabled' => false, 'two_factor_secret' => null]);
        AgencyAdminProfile::factory()->create(['user_id' => $sans2fa->id, 'agency_id' => $this->agence->id]);
        $this->abandonner($echeance, $sans2fa)->assertForbidden()->assertJsonPath('code', 'two_factor_required');
        $this->assertSame(PaymentStatus::Late, $echeance->fresh()->status);
    }

    private function droit(LeasePayment $echeance, ?User $lecteur = null): ?bool
    {
        return $this->actingAsApi($lecteur ?? $this->admin)->getJson("/api/leases/{$this->bail->id}/payments")
            ->json('data.0.abilities.write_off');
    }
}
