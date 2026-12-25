<?php

namespace Tests\Feature\Services;

use App\Exceptions\ApiError;
use App\Jobs\Lease\ApplyLateFeesJob;
use App\Jobs\Lease\ConfirmEarlyTerminationsJob;
use App\Models\Customer;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentFrequency;
use App\Models\Enums\PaymentStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Property;
use App\Models\User;
use App\Services\Lease\EarlyTerminationService;
use App\Services\Lease\LateFeeCalculator;
use App\Services\Model\LeaseService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

/**
 * TCK-1151 (P81.01) — à la sortie du locataire, les échéances de loyer dont la période commence
 * après la date de sortie passent `cancelled` : ni pénalité, ni relance, ni paiement. Avant, la
 * confirmation de la résiliation anticipée ne touchait à aucune échéance, et `ApplyLateFeesJob` pénalisait des loyers postérieurs au départ.
 *
 * L'échéance à cheval sur la date de sortie reste due en entier (aucun prorata) ; une échéance
 * postérieure déjà engagée (réglée, en partie réglée, checkout ouvert) fait refuser la sortie,
 * comme `LeaseRenewalService::handOver` refuse un renouvellement.
 */
class LeaseExitScheduleTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        Carbon::setTestNow('2026-10-20 10:00:00');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_une_echeance_posterieure_deja_reglee_fait_refuser_la_resiliation(): void
    {
        [$lease, $landlord] = $this->leaseWithSchedule();
        $this->rents($lease)['2027-01-01']->forceFill(['status' => PaymentStatus::Paid])->save();

        try {
            $this->sortirLe($lease, $landlord, '2026-12-05');
            $this->fail('la résiliation devait être refusée');
        } catch (ApiError $e) {
            $this->assertSame(409, $e->getStatusCode());
            $this->assertSame('lease.termination_overlaps_paid_schedule', $e->errorCode);
        }

        $this->assertSame(LeaseStatus::Terminating, $lease->fresh()->status);
        $this->assertSame(0, LeasePayment::query()->where('status', PaymentStatus::Cancelled->value)->count());
    }

    public function test_la_confirmation_de_la_resiliation_anticipee_annule_les_loyers_apres_la_date_d_effet(): void
    {
        [$lease, $landlord] = $this->leaseWithSchedule();
        $service = app(EarlyTerminationService::class);
        // Date d'effet le 2026-12-05 : décembre est à cheval, janvier suit.
        $service->request($lease, $landlord, ['effective_date' => '2026-12-05']);
        Invoice::query()->findOrFail($lease->fresh()->early_termination_invoice_id)
            ->forceFill(['status' => InvoiceStatus::Paid])->save();

        Carbon::setTestNow('2026-12-06 10:00:00');
        $service->confirm($lease->fresh(), $landlord);

        $rents = $this->rents($lease);
        $this->assertSame(PaymentStatus::Pending, $rents['2026-11-01']->status);
        $this->assertSame(PaymentStatus::Pending, $rents['2026-12-01']->status);
        foreach (['2027-01-01', '2027-03-01', '2027-06-01'] as $start) {
            $this->assertSame(PaymentStatus::Cancelled, $rents[$start]->status, $start);
        }
        $this->assertSame(6, collect($rents)->where('status', PaymentStatus::Cancelled)->count());
        $log = Activity::query()->where('event', 'lease_termination_schedule_cancelled')->sole();
        $this->assertSame($lease->id, $log->subject_id);
        $this->assertCount(6, $log->properties['cancelled']);

        Carbon::setTestNow('2027-03-15 10:00:00');
        (new ApplyLateFeesJob)->handle(app(LateFeeCalculator::class));
        $this->assertNull($this->rents($lease)['2027-02-01']->late_fee_applied_at);
    }

    public function test_la_tache_de_confirmation_laisse_en_preavis_un_bail_dont_un_loyer_posterieur_est_regle(): void
    {
        [$lease, $landlord] = $this->leaseWithSchedule();
        $service = app(EarlyTerminationService::class);
        $service->request($lease, $landlord, ['effective_date' => '2026-12-05']);
        Invoice::query()->findOrFail($lease->fresh()->early_termination_invoice_id)
            ->forceFill(['status' => InvoiceStatus::Paid])->save();
        $this->rents($lease)['2027-02-01']
            ->forceFill(['status' => PaymentStatus::PartiallyPaid, 'metadata' => ['paid_amount' => 10_000]])->save();

        Carbon::setTestNow('2026-12-06 10:00:00');
        $confirmed = (new ConfirmEarlyTerminationsJob)->handle($service);

        $this->assertSame(0, $confirmed);
        $this->assertSame(LeaseStatus::Terminating, $lease->fresh()->status);
        $this->assertSame(0, LeasePayment::query()
            ->where('lease_id', $lease->id)
            ->where('status', PaymentStatus::Cancelled->value)
            ->count());
    }

    /**
     * TCK-2375 (P04.10) — la sortie annule aussi l'échéance de caution encore due : sans quoi un
     * locataire parti restait relancé et payait en ligne une caution qu'on lui rendrait aussitôt.
     * Tracée à part dans le même journal (`cancelled_deposits`).
     */
    public function test_la_confirmation_de_la_resiliation_anticipee_annule_la_caution_encore_due(): void
    {
        [$lease, $landlord] = $this->leaseWithSchedule();
        $deposit = $this->deposit($lease);
        $deposit->forceFill(['status' => PaymentStatus::Late])->save();
        $service = app(EarlyTerminationService::class);
        $service->request($lease, $landlord, ['effective_date' => '2026-12-05']);
        Invoice::query()->findOrFail($lease->fresh()->early_termination_invoice_id)
            ->forceFill(['status' => InvoiceStatus::Paid])->save();

        Carbon::setTestNow('2026-12-06 10:00:00');
        $service->confirm($lease->fresh(), $landlord);

        $this->assertSame(PaymentStatus::Cancelled, $deposit->fresh()->status);
        $log = Activity::query()->where('event', 'lease_termination_schedule_cancelled')->sole();
        $this->assertSame([$deposit->reference_number], $log->properties['cancelled_deposits']);
        $this->assertCount(6, $log->properties['cancelled'], 'Les loyers annulés restent listés seuls.');
    }

    /** Une caution réglée, en partie réglée ou en cours de paiement n'est pas annulée, et ne fait pas refuser la sortie. */
    public function test_une_caution_reglee_ou_engagee_reste_telle_quelle_a_la_sortie(): void
    {
        [$lease, $landlord] = $this->leaseWithSchedule();
        $deposit = $this->deposit($lease);
        $deposit->forceFill(['status' => PaymentStatus::PartiallyPaid, 'metadata' => ['paid_amount' => 10_000]])->save();

        $this->sortirLe($lease, $landlord, '2026-12-05');

        $this->assertSame(LeaseStatus::Terminated, $lease->fresh()->status);
        $this->assertSame(PaymentStatus::PartiallyPaid, $deposit->fresh()->status);

        [$paidLease, $paidLandlord] = $this->leaseWithSchedule();
        $paid = $this->deposit($paidLease);
        $paid->forceFill(['status' => PaymentStatus::Paid, 'paid_at' => now()])->save();

        $this->sortirLe($paidLease, $paidLandlord, '2026-12-05');

        $this->assertSame(PaymentStatus::Paid, $paid->fresh()->status);

        // En attente, mais un paiement en ligne est ouvert dessus : le locataire est en train de payer.
        [$openLease, $openLandlord] = $this->leaseWithSchedule();
        $open = $this->deposit($openLease);
        $open->forceFill(['metadata' => ['gateway' => [
            'initiated_at' => Carbon::parse('2026-12-05 09:50:00')->toIso8601String(),
            'checkout_url' => 'https://pay.example/c/1',
            'transaction_id' => 'txn_1',
        ]]])->save();

        $this->sortirLe($openLease, $openLandlord, '2026-12-05');

        $this->assertSame(PaymentStatus::Pending, $open->fresh()->status);
    }

    /** Départ demandé aujourd'hui, indemnité réglée, confirmé le jour dit ; l'horloge revient ensuite. */
    private function sortirLe(Lease $lease, User $landlord, string $date): void
    {
        $avant = now()->toDateTimeString();
        $service = app(EarlyTerminationService::class);
        $service->request($lease, $landlord, ['effective_date' => $date]);
        Invoice::query()->findOrFail($lease->fresh()->early_termination_invoice_id)
            ->forceFill(['status' => InvoiceStatus::Paid])->save();
        Carbon::setTestNow($date.' 10:00:00');
        try {
            $service->confirm($lease->fresh(), $landlord);
        } finally {
            Carbon::setTestNow($avant);
        }
    }

    private function deposit(Lease $lease): LeasePayment
    {
        return LeasePayment::query()->where('lease_id', $lease->id)->where('payment_type', 'deposit')->sole();
    }

    /**
     * Bail de douze mois (juillet 2026 à juin 2027) à 100 000, pénalité de 10 %, échéancier émis.
     *
     * @return array{0: Lease, 1: User}
     */
    private function leaseWithSchedule(): array
    {
        $landlord = User::factory()->create();
        $lease = Lease::factory()->active()->create([
            'landlord_id' => $landlord->id,
            'property_id' => Property::factory()->create(['user_id' => $landlord->id])->id,
            'tenant_id' => Customer::factory()->create()->id,
            'start_date' => '2026-07-01',
            'end_date' => '2027-06-30',
            'monthly_rent' => 100_000,
            'payment_frequency' => PaymentFrequency::Monthly,
            'payment_day' => 1,
            'late_fee_percent' => 10,
        ]);
        app(LeaseService::class)->generateSchedule($lease);

        return [$lease->fresh(), $landlord];
    }

    /**
     * @return array<string, LeasePayment> par début de période
     */
    private function rents(Lease $lease): array
    {
        return LeasePayment::query()
            ->where('lease_id', $lease->id)
            ->where('payment_type', 'rent')
            ->orderBy('period_start')
            ->get()
            ->keyBy(fn (LeasePayment $p) => $p->period_start->toDateString())
            ->all();
    }
}
