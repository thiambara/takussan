<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Enums\Currency;
use App\Models\User;
use App\Services\Admin\PlatformSettingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

/**
 * TCK-084 — multi-currency: updating the agency-level currency.
 *
 * P268.04 (TCK-3232) — la devise d'une agence ne se change plus tant que les biens se publient en
 * francs CFA (ADR-0039, amendée le 2026-12-23) : le relevé et le reversement d'une agence passée en
 * euros se fermaient sur ses loyers en francs.
 */
class AgencyCurrencyUpdateTest extends TestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    public function test_show_endpoint_exposes_default_currency(): void
    {
        $admin = User::factory()->create();
        $agency = Agency::factory()->create(['primary_admin_id' => $admin->id]);

        Sanctum::actingAs($admin);

        $this->getJson("/api/agencies/{$agency->id}")
            ->assertOk()
            ->assertJsonPath('data.currency', 'XOF');
    }

    public function test_une_autre_devise_est_refusee_meme_sans_piece_d_argent(): void
    {
        $admin = User::factory()->create();
        $agency = Agency::factory()->create(['primary_admin_id' => $admin->id, 'name' => 'Teranga Immo']);
        Sanctum::actingAs($admin);

        foreach (['fr' => "La devise de l'agence ne peut pas être changée.", 'en' => "The agency's currency cannot be changed."] as $langue => $message) {
            $this->patchJson("/api/agencies/{$agency->id}", ['currency' => 'EUR', 'name' => 'Autre nom'], ['Accept-Language' => $langue])
                ->assertUnprocessable()
                ->assertJsonPath('code', 'agency.currency_locked')
                ->assertJsonPath('message', $message);
        }

        // Refus entier : le reste de la requête n'est pas enregistré.
        $this->assertSame('XOF', $agency->refresh()->currency->value);
        $this->assertSame('Teranga Immo', $agency->name);
    }

    public function test_la_meme_devise_renvoyee_passe_meme_retiree_de_la_plateforme(): void
    {
        $admin = User::factory()->create();
        $agency = Agency::factory()->create(['primary_admin_id' => $admin->id]);
        $ancienne = Agency::factory()->create(['primary_admin_id' => $admin->id, 'currency' => Currency::EUR]);
        $this->app->make(PlatformSettingService::class)->bulkUpdate(['currency.supported' => ['XOF']], $admin);
        Sanctum::actingAs($admin);

        $this->patchJson("/api/agencies/{$agency->id}", ['currency' => 'XOF', 'name' => 'Autre nom'])
            ->assertOk()->assertJsonPath('data.name', 'Autre nom');
        $this->patchJson("/api/agencies/{$ancienne->id}", ['currency' => 'EUR'])
            ->assertOk()->assertJsonPath('data.currency', 'EUR');
        $this->patchJson("/api/agencies/{$ancienne->id}", ['currency' => 'XOF'])
            ->assertUnprocessable()->assertJsonPath('code', 'agency.currency_locked');
    }

    public function test_non_admin_member_cannot_change_currency(): void
    {
        $admin = User::factory()->create();
        $agency = Agency::factory()->create(['primary_admin_id' => $admin->id]);
        $member = User::factory()->create(['agency_id' => $agency->id]);

        Sanctum::actingAs($member);

        $this->patchJson("/api/agencies/{$agency->id}", ['currency' => 'USD'])
            ->assertForbidden();

        $this->assertSame('XOF', $agency->refresh()->currency->value);
    }

    public function test_invalid_currency_is_rejected(): void
    {
        $admin = User::factory()->create();
        $agency = Agency::factory()->create(['primary_admin_id' => $admin->id]);

        Sanctum::actingAs($admin);

        $this->patchJson("/api/agencies/{$agency->id}", ['currency' => 'JPY'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('currency');
    }

    public function test_un_loyer_encaisse_refus_et_releve_toujours_lisible(): void
    {
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $this->septemberOf($this->leaseOf($agency, $landlord, 10));
        $admin = $this->agencyAdmin($agency);
        $releve = "/api/owner-statements?period=2026-09&landlord_id={$landlord->id}&agency_id={$agency->id}";
        Sanctum::actingAs($admin);
        $avant = $this->getJson($releve)->assertOk()->json('data.totals');

        $this->patchJson("/api/agencies/{$agency->id}", ['currency' => 'EUR'])
            ->assertUnprocessable()
            ->assertJsonPath('code', 'agency.currency_locked');

        $this->assertSame('XOF', $agency->refresh()->currency->value);
        $this->assertSame($avant, $this->getJson($releve)->assertOk()->json('data.totals'));
    }
}
