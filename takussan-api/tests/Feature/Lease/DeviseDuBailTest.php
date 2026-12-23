<?php

namespace Tests\Feature\Lease;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\Currency;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-3238 (P268.03) — une agence travaille dans une seule devise : un bail se crée dans celle de son
 * agence (celle du bien, sans agence), et une autre est refusée. Ses loyers ne se reversaient jamais.
 */
class DeviseDuBailTest extends ApiTestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    /** @return array<string, mixed> */
    private function corps(Agency $agency, array $attributes = []): array
    {
        return array_merge([
            'property_id' => Property::factory()->create([
                'agency_id' => $agency->id, 'user_id' => $this->landlordOf($agency)->id, 'currency' => 'XOF',
            ])->id,
            'tenant_id' => Customer::factory()->create(['agency_id' => $agency->id])->id,
            'type' => LeaseType::ResidentialRent->value,
            'start_date' => now()->addWeek()->toDateString(),
            'monthly_rent' => 100_000,
            'deposit_amount' => 0,
        ], $attributes);
    }

    public function test_un_bail_dans_une_autre_devise_que_l_agence_est_refuse(): void
    {
        $agency = $this->moneyAgency();
        $this->actingAs($this->agencyAdmin($agency), 'sanctum');
        $corps = $this->corps($agency, ['currency' => 'EUR']);

        $this->postJson('/api/leases', $corps, ['Accept-Language' => 'fr'])->assertStatus(422)
            ->assertJsonPath('code', 'lease.currency_mismatch')
            ->assertJsonPath('message', 'Le bail doit être dans la devise de l\'agence.');
        $this->postJson('/api/leases/contract-preview', $corps)->assertStatus(422)->assertJsonPath('code', 'lease.currency_mismatch');
        $this->assertSame(0, Lease::query()->count());
    }

    public function test_sans_devise_le_bail_prend_celle_de_l_agence(): void
    {
        foreach (['XOF', 'EUR'] as $devise) {
            $agency = $this->moneyAgency(['currency' => $devise]);
            $this->actingAs($this->agencyAdmin($agency), 'sanctum');

            $this->postJson('/api/leases', $this->corps($agency))->assertCreated()->assertJsonPath('data.currency', $devise);
            $this->postJson('/api/leases', $this->corps($agency, ['currency' => $devise]))->assertCreated();
        }
    }

    public function test_sans_agence_le_bail_prend_la_devise_du_bien(): void
    {
        $host = User::factory()->create();
        $corps = $this->corps($this->moneyAgency());
        Property::query()->whereKey($corps['property_id'])->update(['agency_id' => null, 'user_id' => $host->id]);
        $corps['tenant_id'] = Customer::factory()->create(['agency_id' => null, 'added_by_id' => $host->id])->id;
        $this->actingAs($host, 'sanctum');

        $this->postJson('/api/leases', ['currency' => 'EUR'] + $corps)->assertStatus(422)->assertJsonPath('code', 'lease.currency_mismatch');
        $this->postJson('/api/leases', $corps)->assertCreated()->assertJsonPath('data.currency', 'XOF');
    }

    public function test_les_defauts_proposent_la_devise_de_l_agence_sans_relire_un_prix_dans_une_autre(): void
    {
        $agency = $this->moneyAgency(['currency' => 'EUR']);
        $this->actingAs($this->agencyAdmin($agency), 'sanctum');
        $bien = $this->corps($agency)['property_id'];

        $this->getJson("/api/leases/defaults?property_id={$bien}")->assertOk()
            ->assertJsonPath('data.currency', 'EUR')
            ->assertJsonPath('data.monthly_rent', null)
            ->assertJsonPath('data.property_price', null);
    }

    public function test_un_bail_deja_dans_une_autre_devise_reste_modifiable_tant_qu_elle_ne_change_pas(): void
    {
        $agency = $this->moneyAgency();
        $this->actingAs($this->agencyAdmin($agency), 'sanctum');
        $lease = $this->leaseOf($agency, $this->landlordOf($agency));
        $lease->forceFill(['currency' => 'EUR', 'status' => LeaseStatus::Draft])->save();

        $this->getJson("/api/leases/{$lease->id}")->assertOk()->assertJsonPath('data.currency', 'EUR');
        $this->patchJson("/api/leases/{$lease->id}", ['late_fee_percent' => 5])->assertOk();
        $this->patchJson("/api/leases/{$lease->id}", ['currency' => 'EUR', 'late_fee_percent' => 6])->assertOk();
        $this->patchJson("/api/leases/{$lease->id}", ['currency' => 'USD', 'late_fee_percent' => 7])
            ->assertStatus(422)->assertJsonPath('code', 'lease.currency_mismatch');

        $this->assertSame(6.0, (float) $lease->fresh()->late_fee_percent);
        $this->assertSame(Currency::EUR, $lease->fresh()->currency);
    }

    public function test_un_bail_en_francs_ne_passe_pas_en_euros(): void
    {
        $agency = $this->moneyAgency();
        $this->actingAs($this->agencyAdmin($agency), 'sanctum');
        $lease = $this->leaseOf($agency, $this->landlordOf($agency));
        $lease->forceFill(['currency' => 'XOF', 'status' => LeaseStatus::Draft])->save();

        $this->patchJson("/api/leases/{$lease->id}", ['currency' => 'EUR'])->assertStatus(422)->assertJsonPath('code', 'lease.currency_mismatch');
        $this->patchJson("/api/leases/{$lease->id}", ['currency' => 'XOF'])->assertOk();
    }
}
