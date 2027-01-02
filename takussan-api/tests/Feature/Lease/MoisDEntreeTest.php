<?php

namespace Tests\Feature\Lease;

use App\Models\Customer;
use App\Models\Enums\EntryMonthBilling;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PaymentFrequency;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use App\Services\Lease\RentReviewService;
use App\Services\Model\LeaseService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** ADR-0176 (TCK-4103) — ce que le locataire doit pour le mois de son entrée, selon `leases.entry_month_billing`. */
class MoisDEntreeTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-01-20 09:00:00');
    }

    /** @param  array<string, mixed>  $attributs */
    private function bail(array $attributs = []): Lease
    {
        return Lease::factory()->create($attributs + [
            'type' => LeaseType::ResidentialRent, 'status' => LeaseStatus::Active, 'currency' => 'XOF',
            'start_date' => '2026-01-20', 'end_date' => '2026-12-31', 'payment_day' => 5, 'payment_frequency' => PaymentFrequency::Monthly,
            'monthly_rent' => 300_000, 'monthly_charges' => null, 'deposit_amount' => 0, 'entry_month_billing' => EntryMonthBilling::Prorated,
        ]);
    }

    /** @return list<array{0: string, 1: string, 2: string, 3: float}> échéance, début, fin, montant */
    private function echeances(Lease $bail, LeasePaymentType $nature = LeasePaymentType::Rent): array
    {
        return $bail->payments()->where('payment_type', $nature)->orderBy('due_date')->get()
            ->map(fn ($p): array => [$p->due_date->toDateString(), $p->period_start->toDateString(), $p->period_end->toDateString(), (float) $p->amount])
            ->all();
    }

    /**
     * @param  array<string, mixed>  $attributs
     * @param  list<array{0: string, 1: string, 2: string, 3: float}>  $attendues  les premières échéances
     */
    #[DataProvider('cas')]
    public function test_l_echeancier_suit_le_choix(array $attributs, array $attendues): void
    {
        $bail = $this->bail($attributs);
        app(LeaseService::class)->generateSchedule($bail);

        $this->assertSame($attendues, array_slice($this->echeances($bail), 0, count($attendues)));
    }

    /** @return iterable<string, array{0: array<string, mixed>, 1: list<array{0: string, 1: string, 2: string, 3: float}>}> */
    public static function cas(): iterable
    {
        $fevrier = ['2026-02-05', '2026-02-01', '2026-02-28', 300_000.0];
        yield 'jours habités : 12 sur 31, dus à l\'entrée' => [[], [['2026-01-20', '2026-01-20', '2026-01-31', 116_129.0], $fevrier]];
        yield 'jours habités, entrée avant le jour de paiement' => [['start_date' => '2026-01-03'], [['2026-01-05', '2026-01-03', '2026-01-31', 280_645.0], $fevrier]];
        yield 'jours habités, entrée le 1er : mois entier' => [['start_date' => '2026-01-01'], [['2026-01-05', '2026-01-01', '2026-01-31', 300_000.0], $fevrier]];
        yield 'jours habités, au trimestre' => [['payment_frequency' => PaymentFrequency::Quarterly], [
            ['2026-01-20', '2026-01-20', '2026-01-31', 116_129.0], ['2026-02-05', '2026-02-01', '2026-04-30', 900_000.0], ['2026-05-05', '2026-05-01', '2026-07-31', 900_000.0]]];
        yield 'jours habités, sorti le même mois' => [['end_date' => '2026-01-25'], [['2026-01-20', '2026-01-20', '2026-01-25', 58_065.0]]];
        yield 'jours habités, mois déclaré réglé avant Takussan' => [['rent_settled_until' => '2026-01-01'], [$fevrier]];
        yield 'mois entier, dû à l\'entrée' => [['entry_month_billing' => EntryMonthBilling::Full], [['2026-01-20', '2026-01-01', '2026-01-31', 300_000.0], $fevrier]];
        yield 'mois entier, au trimestre' => [['entry_month_billing' => EntryMonthBilling::Full, 'payment_frequency' => PaymentFrequency::Quarterly], [
            ['2026-01-20', '2026-01-01', '2026-03-31', 900_000.0], ['2026-04-05', '2026-04-01', '2026-06-30', 900_000.0]]];
        yield 'offert' => [['entry_month_billing' => EntryMonthBilling::Free], [$fevrier]];
        yield 'offert, entrée avant le jour de paiement' => [['entry_month_billing' => EntryMonthBilling::Free, 'start_date' => '2026-01-03'], [$fevrier]];
        yield 'bail antérieur : la règle d\'avant' => [['entry_month_billing' => null], [$fevrier]];
        yield 'bail antérieur, entré avant le jour de paiement' => [['entry_month_billing' => null, 'start_date' => '2026-01-03'], [['2026-01-05', '2026-01-01', '2026-01-31', 300_000.0], $fevrier]];
    }

    public function test_les_charges_suivent_la_meme_part(): void
    {
        $bail = $this->bail(['monthly_charges' => 31_000]);
        app(LeaseService::class)->generateSchedule($bail);

        $this->assertSame(['2026-01-20', '2026-01-20', '2026-01-31', 12_000.0], $this->echeances($bail, LeasePaymentType::Charges)[0]);
    }

    public function test_une_revision_de_loyer_garde_la_part_du_mois_d_entree(): void
    {
        $this->travelTo('2026-01-10 09:00:00');
        $bail = $this->bail();
        app(LeaseService::class)->generateSchedule($bail);
        app(RentReviewService::class)->review($bail, $bail->landlord, ['new_rent' => 310_000, 'effective_date' => '2026-01-15', 'reason' => 'Accord des parties']);

        $this->assertSame([120_000.0, 310_000.0], array_column(array_slice($this->echeances($bail), 0, 2), 3));
    }

    public function test_un_bail_neuf_prend_les_jours_habites_sauf_choix_contraire(): void
    {
        $bailleur = User::factory()->create();
        $bien = Property::factory()->create(['user_id' => $bailleur->id, 'contract_type' => 'rent']);
        $locataire = Customer::factory()->create(['added_by_id' => $bailleur->id, 'agency_id' => $bien->agency_id]);
        Sanctum::actingAs($bailleur);
        $corps = ['property_id' => $bien->id, 'tenant_id' => $locataire->id, 'type' => 'residential_rent', 'start_date' => '2026-02-10', 'monthly_rent' => 300_000];

        $this->postJson('/api/leases', $corps)->assertCreated()->assertJsonPath('data.entry_month_billing', 'prorated');
        $offert = $this->postJson('/api/leases', $corps + ['entry_month_billing' => 'free'])->assertCreated()->assertJsonPath('data.entry_month_billing', 'free')->json('data.id');
        $this->postJson('/api/leases', $corps + ['entry_month_billing' => 'half'])->assertJsonValidationErrorFor('entry_month_billing');

        $this->patchJson("/api/leases/{$offert}", ['entry_month_billing' => 'full'])->assertOk()->assertJsonPath('data.entry_month_billing', 'full');
        Lease::query()->whereKey($offert)->update(['status' => LeaseStatus::Active->value]);
        $this->patchJson("/api/leases/{$offert}", ['entry_month_billing' => 'prorated'])->assertUnprocessable();
    }
}
