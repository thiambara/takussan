<?php

namespace Tests\Feature\Jobs;

use App\Jobs\Billing\ProcessTrialExpirations;
use App\Jobs\Billing\RenewAgencySubscriptionPeriods;
use App\Jobs\Booking\CompleteEndedBookingsJob;
use App\Jobs\ExpireBookings;
use App\Jobs\Lease\ApplyLateFeesJob;
use App\Jobs\Lease\ConfirmEarlyTerminationsJob;
use App\Jobs\Lease\ExpireEndedLeasesJob;
use App\Models\Agency;
use App\Models\AgencySubscription;
use App\Models\Booking;
use App\Models\BookingCounterOffer;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\AgencySubscriptionStatus;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\CounterOfferStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Plan;
use App\Models\User;
use Closure;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Context;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

/**
 * P282.03 (TCK-3492) — un élément dont l'écriture lève ne bloque plus les suivants : ils sont traités au même passage,
 * une seule fois, l'échec est rapporté avec l'identifiant de l'élément, et la tâche finit en échec.
 */
class BalayagesIsolesTest extends TestCase
{
    use RefreshDatabase;

    private bool $enPanne = true;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        Carbon::setTestNow('2026-12-24 04:00:00');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** @return array<string, array{class-string, string, Closure(self): list<Model>, Closure(Model): bool, string}> */
    public static function balayages(): array
    {
        return [
            'pénalités, dans une même agence' => [
                ApplyLateFeesJob::class, 'lease_payment_id',
                function (): array {
                    $bail = Lease::factory()->create(['late_fee_percent' => 5, 'late_fee_grace_days' => 0]);

                    return array_map(fn (): Model => self::echeance($bail), range(1, 3));
                },
                fn (Model $e): bool => (string) $e->late_fee_amount === '5000.00',
                'late_fee_applied',
            ],
            'pénalités, d\'une agence à l\'autre' => [
                ApplyLateFeesJob::class, 'lease_payment_id',
                fn (): array => array_map(fn (): Model => self::echeance(Lease::factory()->create([
                    'agency_id' => Agency::factory()->create()->id, 'late_fee_percent' => 5, 'late_fee_grace_days' => 0,
                ])), range(1, 3)),
                fn (Model $e): bool => (string) $e->late_fee_amount === '5000.00',
                'late_fee_applied',
            ],
            'baux échus' => [
                ExpireEndedLeasesJob::class, 'lease_id',
                fn (): array => Lease::factory()->count(3)->active()->create(['end_date' => '2026-12-20'])->all(),
                fn (Model $b): bool => $b->status === LeaseStatus::Expired,
                'lease_expired',
            ],
            'départs anticipés' => [
                ConfirmEarlyTerminationsJob::class, 'lease_id',
                fn (): array => Lease::factory()->count(3)->active()->create([
                    'status' => LeaseStatus::Terminating, 'early_termination_requested_at' => '2026-11-01',
                    'early_termination_requested_by' => User::factory()->create()->id,
                    'early_termination_effective_date' => '2026-12-20', 'early_termination_penalty_amount' => 0,
                ])->all(),
                fn (Model $b): bool => $b->status === LeaseStatus::Terminated,
                'lease_early_termination_confirmed',
            ],
            'demandes échues' => [
                ExpireBookings::class, 'booking_id',
                fn (): array => Booking::factory()->count(3)->create(['status' => BookingStatus::Pending, 'expires_at' => '2026-12-23 04:00:00'])->all(),
                fn (Model $r): bool => $r->status === BookingStatus::Expired,
                'booking_expired',
            ],
            'séjours finis' => [
                CompleteEndedBookingsJob::class, 'booking_id',
                fn (): array => Booking::factory()->count(3)->create([
                    'kind' => BookingKind::Stay, 'status' => BookingStatus::Confirmed,
                    'start_date' => '2026-12-18', 'end_date' => '2026-12-20',
                ])->all(),
                fn (Model $r): bool => $r->status === BookingStatus::Completed,
                'booking_completed',
            ],
            'périodes d\'abonnement' => [
                RenewAgencySubscriptionPeriods::class, 'agency_subscription_id',
                fn (): array => array_map(fn (): Model => self::abonnement([
                    'status' => AgencySubscriptionStatus::Active,
                    'current_period_start' => '2026-11-20 10:00:00', 'current_period_end' => '2026-12-20 10:00:00',
                ]), range(1, 3)),
                fn (Model $a): bool => $a->current_period_end->toDateTimeString() === '2027-01-20 10:00:00',
                '',
            ],
            'fins d\'essai' => [
                ProcessTrialExpirations::class, 'agency_subscription_id',
                fn (): array => array_map(fn (): Model => self::abonnement([
                    'status' => AgencySubscriptionStatus::Trialing, 'trial_ends_at' => '2026-12-23 10:00:00',
                    'current_period_start' => '2026-12-10 10:00:00', 'current_period_end' => '2027-01-10 10:00:00',
                ]), range(1, 3)),
                fn (Model $a): bool => $a->status === AgencySubscriptionStatus::Active,
                '',
            ],
        ];
    }

    #[DataProvider('balayages')]
    public function test_le_premier_en_echec_n_arrete_pas_les_suivants(string $tache, string $cle, Closure $elements, Closure $traite, string $trace): void
    {
        [$premier, $deuxieme, $troisieme] = $elements();
        $this->mettreEnPanne($premier);
        $objets = $this->objetsRapportes($cle);

        $this->assertSame('panne provoquée', $this->jouer($tache), 'la tâche doit finir en échec');

        $this->assertFalse($traite($premier->fresh()));
        $this->assertTrue($traite($deuxieme->fresh()), 'le deuxième attend le premier');
        $this->assertTrue($traite($troisieme->fresh()), 'le troisième attend le premier');
        $this->assertSame([$premier->id], array_values(array_unique($objets->getArrayCopy())));

        // La panne finie : le premier passe à son tour, les autres ne repassent pas.
        $this->enPanne = false;
        $this->assertNull($this->jouer($tache));
        $this->assertTrue($traite($premier->fresh()));
        $this->assertNull($this->jouer($tache));

        if ($trace !== '') {
            foreach ([$premier, $deuxieme, $troisieme] as $element) {
                $this->assertSame(1, Activity::query()->whereMorphedTo('subject', $element)->where('event', $trace)->count());
            }
        }
    }

    /** Les contre-offres échues passaient après la boucle des demandes : elles attendaient aussi. */
    public function test_une_demande_en_echec_ne_retient_pas_les_contre_offres_echues(): void
    {
        $demande = Booking::factory()->create(['status' => BookingStatus::Pending, 'expires_at' => '2026-12-23 04:00:00']);
        $contreOffres = array_map(fn (): Model => self::contreOffre(), range(1, 3));
        $this->mettreEnPanne($demande);
        $this->mettreEnPanne($contreOffres[0]);

        $this->assertSame('panne provoquée', $this->jouer(ExpireBookings::class));

        $this->assertSame(BookingStatus::Pending, $demande->fresh()->status);
        $this->assertSame(CounterOfferStatus::Pending, $contreOffres[0]->fresh()->status);
        $this->assertSame(CounterOfferStatus::Expired, $contreOffres[1]->fresh()->status);
        $this->assertSame(CounterOfferStatus::Expired, $contreOffres[2]->fresh()->status);
    }

    private static function echeance(Lease $bail): LeasePayment
    {
        return LeasePayment::factory()->create([
            'lease_id' => $bail->id, 'amount' => 100_000, 'due_date' => '2026-12-15', 'status' => PaymentStatus::Pending,
            'late_fee_amount' => null, 'late_fee_applied_at' => null,
        ]);
    }

    /** @param  array<string, mixed>  $attributs */
    private static function abonnement(array $attributs): AgencySubscription
    {
        $plan = Plan::query()->firstOrCreate(['code' => 'pro'], [
            'label' => 'Pro', 'monthly_price_xof' => 10_000, 'platform_fee_pct' => 0, 'trial_days' => 0,
            'limits' => [], 'is_active' => true, 'sort_order' => 10,
        ]);

        return AgencySubscription::query()->create([
            'agency_id' => Agency::factory()->create(['status' => AgencyStatus::Active])->id, 'plan_id' => $plan->id,
        ] + $attributs);
    }

    private static function contreOffre(): BookingCounterOffer
    {
        return BookingCounterOffer::query()->forceCreate([
            'booking_id' => Booking::factory()->create(['status' => BookingStatus::Pending, 'expires_at' => null])->id,
            'created_by_id' => User::factory()->create()->id, 'amount' => 90_000, 'status' => CounterOfferStatus::Pending, 'valid_until' => '2026-12-20',
        ]);
    }

    private function mettreEnPanne(Model $element): void
    {
        $element::updating(function (Model $ecrit) use ($element): void {
            if ($this->enPanne && $ecrit->is($element)) {
                throw new RuntimeException('panne provoquée');
            }
        });
    }

    /** @return \ArrayObject<int, mixed> les objets nommés par le contexte des lignes de journal */
    private function objetsRapportes(string $cle): \ArrayObject
    {
        $objets = new \ArrayObject;
        Event::listen(MessageLogged::class, function () use ($objets, $cle): void {
            if (Context::has($cle)) {
                $objets->append(Context::get($cle));
            }
        });

        return $objets;
    }

    /** Le message de l'échec de la tâche, `null` si elle aboutit. */
    private function jouer(string $tache): ?string
    {
        try {
            app()->call([new $tache, 'handle']);
        } catch (RuntimeException $e) {
            return $e->getMessage();
        }

        return null;
    }
}
