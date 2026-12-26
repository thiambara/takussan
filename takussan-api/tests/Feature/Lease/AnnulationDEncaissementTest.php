<?php

namespace Tests\Feature\Lease;

use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\BankStatementLine;
use App\Models\Customer;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\Property;
use App\Models\User;
use App\Services\Payout\OwnerStatementService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Activitylog\Models\Activity;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * P349.01 (TCK-4021 ; ADR-0158, points 1 à 5) — un loyer, des charges ou une caution notés payés à la main par erreur se
 * remettent dus. Avant, aucun geste ne corrigeait la saisie : le loyer réellement dû n'était plus réclamé.
 */
class AnnulationDEncaissementTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private const MOTIF = 'Loyer d’un autre locataire, saisi ici par erreur.';

    private Agency $agence;

    private User $admin;

    private User $bailleur;

    private User $locataire;

    private Lease $bail;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo('2026-12-10 10:00:00');
        $this->agence = Agency::factory()->create(['commission_rate' => 10, 'is_verified' => true]);
        $this->admin = $this->agencyAdmin($this->agence);
        $this->bailleur = User::factory()->withOwnerProfile($this->agence)->create();
        $this->locataire = User::factory()->create();
        $this->bail = Lease::factory()->create([
            'property_id' => Property::factory()->create(['user_id' => $this->bailleur->id, 'agency_id' => $this->agence->id])->id,
            'landlord_id' => $this->bailleur->id,
            'agency_id' => $this->agence->id,
            'commission_rate' => null,
            'tenant_id' => Customer::factory()->create(['agency_id' => $this->agence->id, 'user_id' => $this->locataire->id, 'first_name' => 'Awa', 'last_name' => 'Diop'])->id,
            'status' => LeaseStatus::Active,
        ]);
    }

    /** @param  array<string, mixed>  $champs */
    private function echeance(array $champs = []): LeasePayment
    {
        return LeasePayment::factory()->create([
            'lease_id' => $this->bail->id, 'payer_id' => $this->bail->tenant_id, 'collector_id' => null,
            'payment_type' => LeasePaymentType::Rent, 'status' => PaymentStatus::Pending, 'amount' => 200_000,
            'due_date' => '2026-12-05', 'paid_at' => null, 'payment_method' => null, 'transaction_id' => null, ...$champs,
        ]);
    }

    private function regler(LeasePayment $echeance, string $le = '2026-12-04', ?User $par = null): void
    {
        $this->actingAsApi($par ?? $this->admin)
            ->postJson("/api/lease-payments/{$echeance->id}/mark-paid", ['payment_method' => 'cash', 'paid_at' => $le, 'transaction_id' => 'VIR-1'])
            ->assertOk();
    }

    private function annuler(LeasePayment $echeance, ?User $par = null, array $corps = ['reason' => self::MOTIF])
    {
        return $this->actingAsApi($par ?? $this->admin)->postJson("/api/lease-payments/{$echeance->id}/annul", $corps);
    }

    private function brut(string $periode): float
    {
        return (float) app(OwnerStatementService::class)->statement($this->agence, $this->bailleur, $periode)['totals']['gross'];
    }

    public function test_l_echeance_redevient_due_et_ne_compte_qu_une_fois_payee_a_la_bonne_date(): void
    {
        $echeance = $this->echeance();
        $agent = $this->agencyAgent($this->agence);
        $this->regler($echeance, par: $agent);
        $this->assertSame(200_000.0, $this->brut('2026-12'));

        $this->annuler($echeance)
            ->assertOk()
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.is_overdue', true)
            ->assertJsonPath('data.paid_at', null)
            ->assertJsonPath('data.payment_method', null)
            ->assertJsonPath('data.collector_id', null)
            ->assertJsonPath('data.receipt_available', false)
            ->assertJsonPath('data.paid_amount', 0)
            ->assertJsonPath('data.amount_due', 200_000)
            ->assertJsonPath('data.abilities.record_payment', true)
            ->assertJsonPath('data.abilities.annul_payment', false);
        $this->assertSame(0.0, $this->brut('2026-12'));
        $this->getJson("/api/leases/{$this->bail->id}/receipts/{$echeance->id}/pdf")->assertStatus(422);

        $journal = Activity::query()->where('event', 'lease_payment_annulled')->sole();
        $this->assertSame([$this->admin->id, $echeance->id], [(int) $journal->causer_id, (int) $journal->subject_id]);
        $this->assertEquals(
            ['reason' => self::MOTIF, 'amount' => 200_000, 'payment_method' => 'cash', 'transaction_id' => 'VIR-1', 'recorded_by_id' => $agent->id],
            collect($journal->properties)->only(['reason', 'amount', 'payment_method', 'transaction_id', 'recorded_by_id'])->all(),
        );
        $this->assertStringStartsWith('2026-12-04', $journal->properties['paid_at']);

        $this->regler($echeance, '2026-12-08');
        $this->assertSame(200_000.0, $this->brut('2026'));
    }

    /** Une échéance à qui une pénalité a été appliquée revient en retard, et la pénalité ne bouge pas. */
    public function test_la_penalite_deja_appliquee_reste_due(): void
    {
        $echeance = $this->echeance(['status' => PaymentStatus::Late, 'late_fee_amount' => 10_000, 'late_fee_applied_at' => '2026-12-08 02:00:00']);
        $this->regler($echeance);
        $this->annuler($echeance)->assertOk()->assertJsonPath('data.status', 'late')->assertJsonPath('data.late_fee_outstanding', 10_000);
    }

    public function test_les_deux_parties_averties_du_reglement_recoivent_un_avis_rectificatif(): void
    {
        $echeance = $this->echeance();
        $this->regler($echeance);
        $this->annuler($echeance)->assertOk();

        $auLocataire = AppNotification::query()->where('user_id', $this->locataire->id)->where('code', 'lease_payment.annulled')->sole();
        $this->assertSame(['2026-12-04', '2026-12-05'], [$auLocataire->params['paid_at'], $auLocataire->params['due_date']]);
        $this->assertSame(['amount' => '200000.00', 'currency' => 'XOF'], $auLocataire->params['amount']);
        $auBailleur = AppNotification::query()->where('user_id', $this->bailleur->id)->where('code', 'lease_payment.annulled_landlord')->sole();
        $this->assertSame('Awa Diop', $auBailleur->params['tenant']);
        $this->assertSame(0, AppNotification::query()->where('code', 'like', '%refunded%')->count());

        // Une ligne saisie déjà payée n'avait averti personne.
        $muette = $this->echeance(['status' => PaymentStatus::Paid, 'paid_at' => '2026-12-04', 'marked_paid_at' => null]);
        $this->annuler($muette)->assertOk();
        $this->assertSame(2, AppNotification::query()->where('code', 'like', 'lease_payment.annulled%')->count());
    }

    /** @return iterable<string, array{string, array<string, mixed>, 2?: bool}> */
    public static function refusees(): iterable
    {
        yield 'pas payée' => ['annul_not_paid', ['status' => PaymentStatus::Pending, 'paid_at' => null]];
        yield 'remboursée' => ['annul_not_paid', ['status' => PaymentStatus::Refunded]];
        yield 'restitution de caution' => ['annul_not_paid', ['payment_type' => LeasePaymentType::DepositRefund]];
        yield 'réglée en ligne' => ['annul_settled_online', ['metadata' => ['gateway' => ['settled_by' => 'txn_1']]]];
        yield 'réglée en ligne, avant que le règlement se note' => ['annul_settled_online', ['metadata' => ['gateway' => ['transactions' => [['transaction_id' => 'txn_1']]]]]];
        yield 'rapprochée' => ['annul_reconciled', ['bank_reconciled_at' => '2026-12-09 10:00:00']];
    }

    /** @param  array<string, mixed>  $champs */
    #[DataProvider('refusees')]
    public function test_ce_qui_a_deja_servi_se_defait_d_abord(string $code, array $champs): void
    {
        $echeance = $this->echeance(['status' => PaymentStatus::Paid, 'paid_at' => '2026-12-04 10:00:00', ...$champs]);
        $avant = $echeance->fresh()->getAttributes();

        $this->annuler($echeance)->assertStatus(422)->assertJsonPath('code', "lease_payment.{$code}");
        $this->assertSame($avant, $echeance->fresh()->getAttributes());
        $this->assertSame(0, Activity::query()->where('event', 'lease_payment_annulled')->count());
    }

    public function test_une_caution_s_annule_tant_qu_elle_n_est_pas_restituee(): void
    {
        $caution = $this->echeance(['payment_type' => LeasePaymentType::Deposit]);
        $this->regler($caution);
        $this->annuler($caution)->assertOk()->assertJsonPath('data.status', 'pending');

        $this->regler($caution);
        $restitution = $this->echeance(['payment_type' => LeasePaymentType::DepositRefund]);
        $this->annuler($caution)->assertStatus(422)->assertJsonPath('code', 'lease_payment.annul_deposit_refunded');
        $restitution->update(['status' => PaymentStatus::Cancelled]);
        $this->bail->forceFill(['deposit_refunded_amount' => 50_000])->save();
        $this->annuler($caution)->assertStatus(422)->assertJsonPath('code', 'lease_payment.annul_deposit_refunded');
    }

    public function test_dans_un_reversement_pas_encore_verse_le_refus_dit_lequel_annuler(): void
    {
        $echeance = $this->echeance();
        $this->regler($echeance);
        $reversement = Payout::query()->findOrFail($this->actingAsApi($this->agencyAgent($this->agence))->postJson('/api/payouts', [
            'landlord_id' => $this->bailleur->id, 'lease_payment_ids' => [$echeance->id],
        ])->assertCreated()->assertJsonPath('data.net_amount', 180_000)->json('data.id'));

        $reponse = $this->annuler($echeance)->assertStatus(422)->assertJsonPath('code', 'lease_payment.annul_in_payout');
        $this->assertStringContainsString($reversement->reference_number, $reponse->json('message'));

        $this->postJson("/api/payouts/{$reversement->id}/cancel", ['reason' => 'Loyer saisi par erreur.'])->assertOk();
        $this->annuler($echeance)->assertOk();
    }

    public function test_une_seule_annulation_passe_et_la_ligne_de_banque_proposee_se_libere(): void
    {
        $echeance = $this->echeance();
        $this->regler($echeance);
        $ligne = BankStatementLine::factory()->suggested(LeasePayment::class, $echeance->id)->create();

        $this->annuler($echeance)->assertOk();
        $this->assertNull($ligne->fresh()->matched_payment_id);
        $this->annuler($echeance)->assertStatus(422)->assertJsonPath('code', 'lease_payment.annul_not_paid');
        $this->assertSame(1, Activity::query()->where('event', 'lease_payment_annulled')->count());
    }

    public function test_seul_l_administrateur_de_l_agence_annule_et_avec_un_motif(): void
    {
        $echeance = $this->echeance();
        $this->regler($echeance);
        $droit = fn (User $lecteur) => $this->actingAsApi($lecteur)->getJson("/api/leases/{$this->bail->id}/payments")->json('data.0.abilities.annul_payment');

        foreach ([$this->agencyAgent($this->agence), $this->bailleur, $this->locataire, $this->agencyAdmin(Agency::factory()->create())] as $refuse) {
            // Sans motif : le refus ne dit pas ce que le corps devait porter.
            $this->annuler($echeance, $refuse, [])->assertForbidden();
            $this->assertNotTrue($droit($refuse));
        }
        $this->assertTrue($droit($this->admin));
        $this->annuler($echeance, corps: ['reason' => '  '])->assertStatus(422)->assertJsonValidationErrors('reason');
        $this->assertSame(PaymentStatus::Paid, $echeance->fresh()->status);
    }
}
