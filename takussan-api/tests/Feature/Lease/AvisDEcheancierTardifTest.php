<?php

namespace Tests\Feature\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Jobs\GenerateLeasePaymentSchedule;
use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\User;
use App\Notifications\CodedNotification;
use App\Services\Model\LeaseService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Queue\Jobs\FakeJob;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use RuntimeException;
use Tests\TestCase;

/**
 * TCK-3535 (P297.06) — l'écran de paiements du locataire promet « vous serez prévenu dès que la première
 * échéance est émise » : un échéancier émis APRÈS l'activation l'en avise, une fois.
 */
class AvisDEcheancierTardifTest extends TestCase
{
    use RefreshDatabase;

    private User $locataire;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo('2026-10-10 10:00:00');
        $this->locataire = User::factory()->create(['phone' => '+221770000001', 'phone_verified_at' => now()]);
    }

    /** @param array<string, mixed> $attributs */
    private function bail(array $attributs = []): Lease
    {
        return Lease::factory()->create($attributs + [
            'tenant_id' => Customer::factory()->create(['user_id' => $this->locataire->id])->id,
            'status' => LeaseStatus::Active,
            'start_date' => '2026-10-13',
            'end_date' => '2027-04-12',
            'monthly_rent' => 100_000,
            'monthly_charges' => 10_000,
            'deposit_amount' => 200_000,
            'payment_day' => 5,
        ]);
    }

    private function emettre(Lease $bail): void
    {
        Sanctum::actingAs($bail->landlord);
        $this->postJson("/api/leases/{$bail->id}/payments/generate-schedule")->assertOk();
    }

    /** La tâche telle que le worker la joue à sa `$tentative`-ième prise. */
    private function jouer(Lease $bail, int $tentative): void
    {
        $tache = new GenerateLeasePaymentSchedule($bail);
        $tache->setJob(new class($tentative) extends FakeJob
        {
            public function __construct(private readonly int $tentative) {}

            public function attempts(): int
            {
                return $this->tentative;
            }
        });
        app()->call([$tache, 'handle']);
    }

    /** @return list<array<string, mixed>> les paramètres de chaque avis d'échéancier du locataire */
    private function avis(): array
    {
        return AppNotification::query()
            ->where('user_id', $this->locataire->id)
            ->where('code', 'lease_payment.schedule_issued')
            ->get()->pluck('params')->all();
    }

    public function test_l_emission_manuelle_avise_une_fois_avec_la_caution_due_d_abord(): void
    {
        $bail = $this->bail();

        $this->emettre($bail);

        $this->assertCount(1, $this->avis());
        $this->assertEqualsCanonicalizing([
            'amount' => ['amount' => '200000.00', 'currency' => 'XOF'],
            'due_date' => '2026-10-13',
            'property' => $bail->property->title,
        ], $this->avis()[0]);
        Notification::assertSentToTimes($this->locataire, CodedNotification::class, 1);
        // Cloche et e-mail : jamais de SMS, même vers un téléphone vérifié.
        Notification::assertSentTo($this->locataire, CodedNotification::class,
            fn (CodedNotification $avis, array $canaux): bool => $canaux === ['mail']);
    }

    /** Sans caution : le loyer et les charges du même jour, comme la relance fusionnée (TCK-2679). */
    public function test_sans_caution_le_montant_reunit_ce_qui_est_du_le_premier_jour(): void
    {
        $this->emettre($this->bail(['deposit_amount' => 0]));

        $this->assertSame('2026-11-05', $this->avis()[0]['due_date']);
        $this->assertEquals(110_000, $this->avis()[0]['amount']['amount']);
    }

    /** Une caution déjà réglée n'est plus à payer : le premier loyer est annoncé. */
    public function test_une_caution_reglee_n_est_pas_la_premiere_echeance(): void
    {
        $bail = $this->bail();
        LeasePayment::factory()->paid()->create([
            'lease_id' => $bail->id, 'payment_type' => LeasePaymentType::Deposit, 'amount' => 200_000, 'due_date' => '2026-10-13',
        ]);

        $this->emettre($bail);

        $this->assertSame('2026-11-05', $this->avis()[0]['due_date']);
    }

    public function test_l_activation_ordinaire_n_envoie_aucun_avis_de_plus(): void
    {
        $bail = $this->bail(['status' => LeaseStatus::Draft]);

        app(LeaseService::class)->activate($bail);

        $this->assertGreaterThan(0, $bail->payments()->count());
        $this->assertSame([], $this->avis());
    }

    public function test_la_tache_rejouee_par_le_worker_apres_un_echec_avise(): void
    {
        $this->jouer($this->bail(), 2);

        $this->assertCount(1, $this->avis());
    }

    public function test_la_tache_a_sa_premiere_prise_n_avise_pas(): void
    {
        $bail = $this->bail();

        $this->jouer($bail, 1);

        $this->assertGreaterThan(0, $bail->payments()->count());
        $this->assertSame([], $this->avis());
    }

    /** `queue:retry` remet le compteur de tentatives à zéro : l'échec définitif laisse sa trace sur le bail. */
    public function test_la_tache_relancee_apres_un_echec_definitif_avise(): void
    {
        $bail = $this->bail();
        (new GenerateLeasePaymentSchedule($bail))->failed(new RuntimeException('base coupée'));

        $this->jouer($bail, 1);

        $this->assertCount(1, $this->avis());
    }

    /** L'échec définitif d'un AUTRE bail ne dit rien de celui-ci. */
    public function test_l_echec_d_un_autre_bail_ne_compte_pas(): void
    {
        (new GenerateLeasePaymentSchedule($this->bail()))->failed(new RuntimeException('base coupée'));

        $this->jouer($this->bail(), 1);

        $this->assertSame([], $this->avis());
    }

    /** L'échéancier est déjà là (émis à la main entre deux tentatives) : la tâche n'écrit rien et se tait. */
    public function test_une_emission_qui_n_ecrit_rien_n_avise_pas(): void
    {
        $bail = $this->bail();
        LeasePayment::factory()->create([
            'lease_id' => $bail->id, 'payment_type' => LeasePaymentType::Rent, 'status' => PaymentStatus::Pending,
        ]);

        $this->jouer($bail, 2);

        $this->assertSame([], $this->avis());
        Notification::assertNothingSent();
    }

    public function test_un_locataire_sans_compte_ne_recoit_rien(): void
    {
        $this->emettre($this->bail(['tenant_id' => Customer::factory()->create(['user_id' => null, 'phone' => '+221770000002'])->id]));

        $this->assertSame(0, AppNotification::query()->where('code', 'lease_payment.schedule_issued')->count());
        Notification::assertNothingSent();
    }

    public function test_le_texte_dit_la_date_et_le_montant_sans_parler_de_loyer(): void
    {
        $this->emettre($this->bail());
        $avis = AppNotification::query()->where('code', NotificationCode::LeasePaymentScheduleIssued->value)->firstOrFail();

        $this->assertStringContainsString('200', $avis->body);
        $this->assertStringContainsString('2026', $avis->body);
        $this->assertStringNotContainsString(':', str_replace('paiement :', '', $avis->body));
        $this->assertStringNotContainsStringIgnoringCase('loyer', $avis->title.$avis->body);
    }
}
