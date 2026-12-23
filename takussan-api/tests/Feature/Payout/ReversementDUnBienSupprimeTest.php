<?php

namespace Tests\Feature\Payout;

use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Currency;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\ServiceProviderBillStatus;
use App\Models\MaintenanceRequest;
use App\Models\Property;
use App\Models\ServiceProviderBill;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

/**
 * TCK-3247 (P267.01) — la création d'un reversement accepte tout ce que sa préparation propose, bien supprimé compris, aux mêmes
 * montants ; la pièce d'un autre bailleur ou d'une autre agence reste refusée.
 */
class ReversementDUnBienSupprimeTest extends TestCase
{
    use BuildsMoneyOut, CreatesAgencyMembers, RefreshDatabase;

    private User $bailleur;

    /** @var array<string, int> les pièces du bien : loyer, acompte, facture */
    private array $pieces;

    /** @return array<string, array{list<string>, bool}> [pièces citées, bien supprimé] */
    public static function cas(): array
    {
        $cas = [];
        foreach (['acompte seul' => ['acompte'], 'loyer et facture' => ['loyer', 'facture'], 'tout' => ['loyer', 'acompte', 'facture']] as $nom => $pieces) {
            $cas["{$nom}, bien en place"] = [$pieces, false];
            $cas["{$nom}, bien supprimé"] = [$pieces, true];
        }

        return $cas;
    }

    private function poser(bool $supprime): void
    {
        Notification::fake();
        $agence = $this->moneyAgency();
        $this->bailleur = $this->landlordOf($agence);
        $bail = $this->leaseOf($agence, $this->bailleur);
        $bien = Property::query()->findOrFail($bail->property_id);
        $reservation = Booking::factory()->create(['property_id' => $bien->id, 'agency_id' => $agence->id, 'status' => BookingStatus::Completed]);
        $acompte = BookingPayment::factory()->create([
            'booking_id' => $reservation->id, 'amount' => 60_000, 'currency' => Currency::XOF, 'payment_type' => BookingPaymentType::Deposit,
            'status' => PaymentStatus::Paid, 'paid_at' => '2026-09-11 10:00:00',
        ]);
        $intervention = MaintenanceRequest::factory()->create(['property_id' => $bien->id, 'status' => MaintenanceStatus::Completed]);
        $facture = ServiceProviderBill::factory()->create([
            'maintenance_request_id' => $intervention->id, 'property_id' => $bien->id, 'agency_id' => $agence->id, 'amount' => 3_800,
            'currency' => Currency::XOF, 'status' => ServiceProviderBillStatus::Validated, 'rechargeable_to_landlord' => true,
        ]);
        $this->pieces = ['loyer' => $this->leasePayment($bail, 200_000)->id, 'acompte' => $acompte->id, 'facture' => $facture->id];
        if ($supprime) {
            $bien->delete();
        }
        Sanctum::actingAs($this->agencyAdmin($agence));
    }

    /**
     * @param  list<string>  $noms
     * @return array<string, mixed>
     */
    private function corps(User $bailleur, array $noms): array
    {
        $champs = ['loyer' => 'lease_payment_ids', 'acompte' => 'booking_payment_ids', 'facture' => 'service_provider_bill_ids'];
        $corps = ['landlord_id' => $bailleur->id];
        foreach ($noms as $nom) {
            $corps[$champs[$nom]] = [$this->pieces[$nom]];
        }

        return $corps;
    }

    /** @param  list<string>  $noms */
    #[DataProvider('cas')]
    public function test_ac1_ce_que_la_preparation_propose_se_reverse(array $noms, bool $supprime): void
    {
        $this->poser($supprime);
        $preparation = $this->getJson("/api/payouts/preparation?landlord_id={$this->bailleur->id}&period_start=2026-09-01&period_end=2026-12-31")
            ->assertOk()->json('data');
        $this->assertSame(
            [[$this->pieces['loyer']], [$this->pieces['acompte']], [$this->pieces['facture']]],
            array_map(fn (string $l): array => array_column($preparation['lines'][$l], 'id'), ['lease_payments', 'booking_payments', 'service_provider_bills']),
        );

        $reversement = $this->postJson('/api/payouts', $this->corps($this->bailleur, $noms))->assertCreated()->json('data');

        $brut = 200_000 * (int) in_array('loyer', $noms, true) + 60_000 * (int) in_array('acompte', $noms, true);
        $this->assertEquals($brut, $reversement['gross_amount']);
        if (count($noms) === 3) {
            $this->assertEquals(
                [$preparation['totals']['gross'], $preparation['totals']['commission'], $preparation['totals']['net']],
                [$reversement['gross_amount'], $reversement['commission_amount'], $reversement['net_amount']],
            );
        }
    }

    public function test_ac2_la_piece_d_un_autre_bailleur_ou_d_une_autre_agence_reste_refusee(): void
    {
        $this->poser(true);
        $autre = $this->landlordOf($this->bailleur->ownerProfiles()->firstOrFail()->agency);
        foreach (['acompte' => 'booking_payment_ids', 'facture' => 'service_provider_bill_ids', 'loyer' => 'lease_payment_ids'] as $nom => $champ) {
            $this->postJson('/api/payouts', $this->corps($autre, [$nom]))->assertStatus(422)->assertJsonValidationErrors([$champ]);
        }

        $ailleurs = $this->moneyAgency();
        $this->bailleur->ownerProfiles()->create(['agency_id' => $ailleurs->id]);
        Sanctum::actingAs($this->agencyAdmin($ailleurs));
        foreach (['acompte' => 'booking_payment_ids', 'facture' => 'service_provider_bill_ids'] as $nom => $champ) {
            $this->postJson('/api/payouts', $this->corps($this->bailleur, [$nom]))->assertStatus(422)->assertJsonValidationErrors([$champ]);
        }
        $this->assertDatabaseCount('payouts', 0);
    }
}
