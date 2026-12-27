<?php

namespace Tests\Feature\Payments;

use App\Domain\Notifications\NotificationCode;
use App\Jobs\SendLeasePaymentReminders;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\Enums\CollaboratorRole;
use App\Models\Enums\Currency;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\PropertyCollaborator;
use App\Models\ServiceProviderBill;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Support\MaintenanceActors;
use Tests\TestCase;

/**
 * TCK-4065 (angle 365) — deux devises ne s'additionnent ni ne se comparent : ni dans le dû du locataire, ni dans le
 * récapitulatif d'un agent, ni contre un plafond, et un coût se dit dans la devise de son agence.
 */
class DevisesQuiNeSAdditionnentPasTest extends TestCase
{
    use MaintenanceActors, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        Carbon::setTestNow('2026-09-30 08:00:00');
    }

    private function dette(Agency $agence, User $locataire, Currency $devise, int $montant, ?User $agent = null): Lease
    {
        $bailleur = User::factory()->create();
        $bien = Property::factory()->create(['user_id' => $bailleur->id, 'agency_id' => $agence->id, 'currency' => $devise]);
        if ($agent !== null) {
            PropertyCollaborator::query()->create(['property_id' => $bien->id, 'user_id' => $agent->id, 'role' => CollaboratorRole::Agent->value, 'invited_at' => now()]);
        }
        $bail = Lease::factory()->create([
            'agency_id' => $agence->id, 'property_id' => $bien->id, 'landlord_id' => $bailleur->id,
            'tenant_id' => Customer::factory()->create(['user_id' => $locataire->id, 'agency_id' => $agence->id])->id,
            'status' => LeaseStatus::Active, 'currency' => $devise, 'signed_at' => now()->subYear(),
        ]);
        LeasePayment::factory()->create([
            'lease_id' => $bail->id, 'payer_id' => $bail->tenant_id, 'payment_type' => LeasePaymentType::Rent, 'amount' => $montant,
            'currency' => $devise, 'status' => PaymentStatus::Pending, 'due_date' => '2026-09-29',
            'late_fee_amount' => null, 'late_fee_applied_at' => null, 'late_fee_paid_at' => null,
        ]);

        return $bail;
    }

    public function test_le_recapitulatif_de_l_agent_dit_chaque_devise(): void
    {
        $agence = Agency::factory()->create();
        $agent = $this->agentOf($agence, ['preferred_language' => 'fr']);
        $this->dette($agence, User::factory()->create(), Currency::EUR, 900, $agent);
        $this->dette($agence, User::factory()->create(), Currency::XOF, 300_000, $agent);

        app()->call([new SendLeasePaymentReminders, 'handle']);

        $avis = AppNotification::query()->where('user_id', $agent->id)->where('code', NotificationCode::LeasePaymentOverdueDigest->value)->sole();
        $this->assertSame(['300000.00', 'XOF'], [$avis->params['total']['amount'], $avis->params['total']['currency']]);
        $this->assertSame([['900.00', 'EUR']], array_map(fn (array $m): array => [$m['amount'], $m['currency']], $avis->params['total']['others']));
        $this->assertStringNotContainsString('300 900', str_replace(["\u{202F}", "\u{00A0}"], ' ', $avis->body));
    }

    public function test_le_du_du_locataire_garde_chaque_devise_a_part(): void
    {
        $locataire = User::factory()->create();
        $xof = Agency::factory()->create();
        $eur = Agency::factory()->create(['currency' => Currency::EUR]);
        $this->dette($eur, $locataire, Currency::EUR, 900);
        $this->dette($xof, $locataire, Currency::XOF, 300_000);

        Sanctum::actingAs($locataire);
        $du = $this->getJson('/api/me/rent-summary')->assertOk()->json('data');

        $parDevise = [$du['currency'] => $du['total_due']] + array_column($du['other_currencies'] ?? [], 'total_due', 'currency');
        ksort($parDevise);
        $this->assertEquals(['EUR' => 900, 'XOF' => 300_000], $parDevise);
        $this->assertEquals($du['total_due'], $du['parts']['payable_online'] + $du['parts']['payable_at_agency']);
        $agences = collect($du['agencies'])->keyBy('id');
        $this->assertEquals([900, 'EUR'], [$agences[$eur->id]['payable_at_agency'], $agences[$eur->id]['currency']]);
        $this->assertEquals([300_000, 'XOF'], [$agences[$xof->id]['payable_at_agency'], $agences[$xof->id]['currency']]);
    }

    /** Le bail montré est soldé, l'autre, d'une autre devise, est dû : le total se dit dans la devise de la dette. */
    public function test_le_du_se_dit_dans_la_devise_de_ce_qui_est_du(): void
    {
        $locataire = User::factory()->create();
        $agence = Agency::factory()->create();
        $this->dette($agence, $locataire, Currency::EUR, 900)->update(['start_date' => '2024-01-01']);
        $solde = $this->dette($agence, $locataire, Currency::XOF, 300_000);
        $solde->update(['start_date' => '2026-01-01']);
        $solde->payments()->update(['status' => PaymentStatus::Paid->value, 'paid_at' => now()]);

        Sanctum::actingAs($locataire);
        $du = $this->getJson('/api/me/rent-summary')->assertOk()->assertJsonMissingPath('data.other_currencies')->json('data');
        $this->assertEquals([900, 'EUR', 'due'], [$du['total_due'], $du['currency'], $du['schedule_state']]);
    }

    public function test_un_devis_d_une_autre_devise_que_le_plafond_attend_le_bailleur(): void
    {
        ['mr' => $mr, 'agency' => $agence, 'landlord' => $bailleur] = $this->maintenanceScenario(MaintenanceStatus::QuoteSubmitted, [
            'quote_amount' => 9_000, 'quote_currency' => 'EUR', 'quote_submitted_at' => now(),
        ]);
        OwnerProfile::query()->where('user_id', $bailleur->id)->where('agency_id', $agence->id)->update(['works_approval_threshold' => 50_000]);

        Sanctum::actingAs($this->agentOf($agence));
        // Le plafond est en francs : il ne se montre pas à côté d'un devis en euros.
        $this->getJson("/api/maintenance-requests/{$mr->id}")->assertOk()->assertJsonPath('data.owner_approval_threshold', null);
        $this->postJson("/api/maintenance-requests/{$mr->id}/quote/approve")->assertOk()->assertJsonPath('data.status', 'awaiting_owner');
    }

    /** Sans devis, le coût des travaux se dit dans la devise de l'agence : 120,50 € devenaient une facture de « 121 F ». */
    public function test_un_cout_sans_devis_est_dans_la_devise_de_l_agence(): void
    {
        ['mr' => $mr, 'agency' => $agence, 'provider' => $prestataire] = $this->maintenanceScenario(MaintenanceStatus::InProgress);
        $agence->forceFill(['currency' => Currency::EUR])->saveQuietly();
        $mr->forceFill(['quote_currency' => null, 'lease_id' => null])->saveQuietly();

        Sanctum::actingAs($this->agentOf($agence));
        $this->postJson("/api/maintenance-requests/{$mr->id}/quote-alternatives", ['provider_name' => 'Autre artisan', 'amount' => 99.5])->assertCreated();
        $this->assertSame([99.5, 'EUR'], [(float) $mr->quoteAlternatives()->sole()->amount, $mr->quoteAlternatives()->sole()->currency->value]);

        $this->putJson("/api/maintenance-requests/{$mr->id}/complete", ['actual_cost' => 120.5])->assertOk();
        $this->assertSame('120.50', $mr->refresh()->actual_cost);
        $facture = ServiceProviderBill::query()->where('maintenance_request_id', $mr->id)->sole();
        $this->assertSame(['120.50', 'EUR'], [(string) $facture->amount, $facture->currency->value]);
        $compteRendu = view('pdf.maintenance.completion-report', ['mr' => $mr->fresh(), 'property' => $mr->property, 'provider' => $prestataire, 'agency' => $agence->fresh(), 'locale' => 'fr', 'before' => [], 'missing_before' => 0, 'after' => [], 'missing_after' => 0, 'title' => '', 'document_label' => ''])->render();
        $this->assertStringContainsString('€', $compteRendu);
    }
}
