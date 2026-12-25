<?php

namespace Tests\Feature\Property;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PropertyStatus;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-3771 (P327.02) — un bien ne s'archive pas tant qu'une location y est en cours, en préavis ou en signature : il
 * quittait les tuiles du portefeuille avec son loyer en retard. Une vente ne le retient pas. Le même refus par les
 * trois chemins, et le droit `archive` le dit avant le geste. Le retrait par le radar a ses propres tests
 * (`AdvertiserRevocationTest`).
 */
class ArchivageSousLocationTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    private User $agent;

    protected function setUp(): void
    {
        parent::setUp();
        $this->agence = Agency::factory()->create();
        $this->agent = $this->agencyAdmin($this->agence);
    }

    private function bien(): Property
    {
        return Property::factory()->published()->create(['agency_id' => $this->agence->id]);
    }

    private function bail(Property $bien, LeaseStatus $statut, LeaseType $type = LeaseType::ResidentialRent): void
    {
        Lease::factory()->create([
            'property_id' => $bien->id, 'landlord_id' => $bien->user_id, 'agency_id' => $this->agence->id,
            'tenant_id' => Customer::factory()->create(['agency_id' => $this->agence->id])->id,
            'status' => $statut, 'type' => $type,
        ]);
    }

    private function archivable(Property $bien): bool
    {
        return $this->actingAsApi($this->agent)->getJson("/api/properties/{$bien->id}")->assertOk()->json('data.abilities.archive');
    }

    #[DataProvider('locationsOuvertes')]
    public function test_une_location_ouverte_refuse_l_archivage_par_les_trois_chemins(LeaseStatus $statut): void
    {
        $bien = $this->bien();
        $libre = $this->bien();
        $this->bail($bien, $statut);
        $this->actingAsApi($this->agent);
        $tuiles = fn (): array => $this->getJson('/api/properties/portfolio-summary')->assertOk()->json();
        $avant = $tuiles();

        $this->assertFalse($this->archivable($bien));
        $this->putJson("/api/properties/{$bien->id}/status", ['status' => 'archived'])
            ->assertStatus(422)->assertJsonPath('code', 'property.has_open_lease');
        $this->patchJson("/api/properties/{$bien->id}", ['status' => 'archived'])
            ->assertStatus(422)->assertJsonPath('code', 'property.has_open_lease');
        $this->assertSame(PropertyStatus::Available, $bien->refresh()->status);
        $this->assertSame($avant, $tuiles());

        // En lot : le motif par bien, et les autres passent.
        $this->postJson('/api/properties/bulk-archive', ['property_ids' => [$bien->id, $libre->id]])->assertOk()
            ->assertJsonPath('archived', 1)
            ->assertJsonPath('failed', [['id' => $bien->id, 'reason' => 'has_open_lease']]);
        $this->assertSame(PropertyStatus::Available, $bien->refresh()->status);
        $this->assertSame(PropertyStatus::Archived, $libre->refresh()->status);
    }

    /** @return array<string, array{LeaseStatus}> */
    public static function locationsOuvertes(): array
    {
        return [
            'en cours' => [LeaseStatus::Active],
            'en préavis' => [LeaseStatus::Terminating],
            'en signature' => [LeaseStatus::PendingSignature],
        ];
    }

    public function test_ni_une_vente_ni_une_location_close_ne_retiennent_le_bien(): void
    {
        foreach ([[LeaseStatus::Active, LeaseType::Sale], [LeaseStatus::Terminated, LeaseType::ResidentialRent], [LeaseStatus::Draft, LeaseType::ResidentialRent]] as [$statut, $type]) {
            $bien = $this->bien();
            $this->bail($bien, $statut, $type);
            $this->assertTrue($this->archivable($bien), "{$type->value} {$statut->value}");
            $this->putJson("/api/properties/{$bien->id}/status", ['status' => 'archived'])->assertOk()->assertJsonPath('data.status', 'archived');
        }
    }

    /** Une vente signée retient toujours la suppression : les deux refus lisent les mêmes baux, pas la même règle. */
    public function test_une_vente_signee_s_archive_sans_se_supprimer(): void
    {
        $bien = $this->bien();
        $this->bail($bien, LeaseStatus::Active, LeaseType::Sale);

        $this->actingAsApi($this->agent)->getJson("/api/properties/{$bien->id}")->assertOk()
            ->assertJsonPath('data.abilities.archive', true)
            ->assertJsonPath('data.abilities.delete', false);
    }

    /** Un bail qui s'active en même temps attend le verrou du bien : l'archivage le prend avant de juger. */
    public function test_l_archivage_juge_sous_le_verrou_du_bien(): void
    {
        $bien = $this->bien();
        $ordre = [];
        DB::listen(function ($q) use (&$ordre): void {
            if (str_contains($q->sql, 'from "properties"') && str_contains($q->sql, 'for update')) {
                $ordre[] = 'verrou';
            }
            if (str_contains($q->sql, 'from "leases"')) {
                $ordre[] = 'baux';
            }
        });
        $this->actingAsApi($this->agent);
        foreach ([
            fn () => $this->putJson("/api/properties/{$bien->id}/status", ['status' => 'archived']),
            fn () => $this->patchJson("/api/properties/{$bien->id}", ['status' => 'archived']),
            fn () => $this->postJson('/api/properties/bulk-archive', ['property_ids' => [$bien->id]]),
        ] as $geste) {
            $bien->refresh()->update(['status' => PropertyStatus::Available]);
            $ordre = [];
            $geste()->assertOk();
            $this->assertSame(['verrou', 'baux'], array_slice($ordre, 0, 2));
        }
    }
}
