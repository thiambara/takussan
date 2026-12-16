<?php

namespace Tests\Feature\Dashboard;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\Capability;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\Property;
use App\Models\User;
use App\Services\Property\BailleurDuBien;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-285 — `ExportDataService::scopeToActor()` balayé PAR ACTEUR.
 *
 * `GET /api/export/{entity}` déverse des lignes brutes — montants, noms,
 * e-mails, téléphones — dans un fichier que l'appelant emporte. Le seul point
 * qui décide de ce qu'il emporte est `scopeToActor()`, mesuré le 2026-08-15
 * à 14 de ses 31 lignes : les branches propriétaire, locataire et « aucun
 * profil » n'étaient jamais exécutées, et `customers()` était à 0/21.
 * `ExportControllerTest` n'éprouve qu'un seul acteur — l'admin d'agence.
 *
 * Chaque agence porte un montant-marqueur : le voir apparaître dans l'export
 * d'un autre acteur, c'est la fuite elle-même, lisible dans le CSV.
 */
class ExportScopingTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private const AMOUNT_A = 111111;      // agence A, bail du propriétaire A

    private const AMOUNT_A_OTHER = 444444; // agence A, bail d'un AUTRE propriétaire

    private const AMOUNT_B = 222222;      // agence B

    private const AMOUNT_B_TENANT = 333333; // agence B, bail du locataire A sous sa seconde fiche

    private Agency $agencyA;

    private Agency $agencyB;

    private User $ownerA;

    private Customer $tenantA;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agencyA = Agency::factory()->create();
        $this->agencyB = Agency::factory()->create();

        $this->ownerA = User::factory()->create(['agency_id' => $this->agencyA->id]);
        $this->tenantA = Customer::factory()->create(['agency_id' => $this->agencyA->id]);

        // Agence A — un bail du propriétaire A, payé par le locataire A.
        $leaseA = Lease::factory()->active()->create([
            'agency_id' => $this->agencyA->id,
            'landlord_id' => $this->ownerA->id,
            'tenant_id' => $this->tenantA->id,
            'property_id' => Property::factory()->create([
                'agency_id' => $this->agencyA->id,
                'user_id' => $this->ownerA->id,
            ])->id,
        ]);
        $this->payment($leaseA, $this->tenantA, self::AMOUNT_A);

        // Agence A — un bail d'un AUTRE propriétaire, payé par un AUTRE
        // locataire. C'est le témoin qui distingue « voit son agence » de
        // « voit ses propres biens » : sans lui, les deux se confondent.
        $otherOwnerA = User::factory()->create(['agency_id' => $this->agencyA->id]);
        $otherTenantA = Customer::factory()->create(['agency_id' => $this->agencyA->id]);
        $leaseAOther = Lease::factory()->active()->create([
            'agency_id' => $this->agencyA->id,
            'landlord_id' => $otherOwnerA->id,
            'tenant_id' => $otherTenantA->id,
            'property_id' => Property::factory()->create([
                'agency_id' => $this->agencyA->id,
                'user_id' => $otherOwnerA->id,
            ])->id,
        ]);
        $this->payment($leaseAOther, $otherTenantA, self::AMOUNT_A_OTHER);

        // Agence B — l'autre tenant.
        $leaseB = Lease::factory()->active()->create([
            'agency_id' => $this->agencyB->id,
            'property_id' => Property::factory()->create(['agency_id' => $this->agencyB->id])->id,
        ]);
        $this->payment($leaseB, Customer::factory()->create(['agency_id' => $this->agencyB->id]), self::AMOUNT_B);
    }

    // ─── Super-admin : ses profils, rien d'autre (ADR-0144) ──────

    /** `/api/export` est de `/app` : le super-admin n'y emporte aucune agence dont il n'est pas membre. */
    public function test_a_super_admin_exports_no_agency_he_is_not_a_member_of(): void
    {
        $this->apiActingAsRole('super_admin');

        $body = $this->export('payments');
        $this->assertStringNotContainsString((string) self::AMOUNT_A, $body);
        $this->assertStringNotContainsString((string) self::AMOUNT_B, $body);
    }

    // ─── Staff d'agence : son agence, toute son agence ───────────

    public function test_an_agency_admin_exports_his_agency_and_only_his_agency(): void
    {
        $this->apiActingAsRole('agency_admin', ['agency' => $this->agencyA]);

        $payments = $this->export('payments');
        $this->assertStringContainsString((string) self::AMOUNT_A, $payments);
        $this->assertStringContainsString((string) self::AMOUNT_A_OTHER, $payments);
        $this->assertStringNotContainsString((string) self::AMOUNT_B, $payments);
    }

    /**
     * TCK-587 (ADR-0031 §2) — l'agent du rôle système n'exporte plus : `payments.export` et
     * `crm.export` ne sont pas dans son rôle (`ExportCapabilityTest`). Le périmètre se vérifie donc
     * sur un agent dont le rôle personnalisé les porte.
     */
    public function test_an_agent_exports_his_agency_and_only_his_agency(): void
    {
        $this->actingAs($this->agentWith($this->agencyA, Capability::PaymentsExport, Capability::CrmExport), 'sanctum');

        $payments = $this->export('payments');
        $this->assertStringContainsString((string) self::AMOUNT_A, $payments);
        $this->assertStringNotContainsString((string) self::AMOUNT_B, $payments);

        $customers = $this->export('customers');
        $this->assertStringContainsString($this->tenantA->email, $customers);
    }

    public function test_agency_staff_never_export_the_customers_of_another_agency(): void
    {
        $foreign = Customer::factory()->create([
            'agency_id' => $this->agencyB->id,
            'email' => 'cible@agence-b.test',
        ]);

        $this->apiActingAsRole('agency_admin', ['agency' => $this->agencyA]);

        $customers = $this->export('customers');
        $this->assertStringContainsString($this->tenantA->email, $customers);
        $this->assertStringNotContainsString($foreign->email, $customers);
    }

    /**
     * TCK-3006 — l'export ne rend jamais plus que la liste (`ClientsLisibles`). Le personnel sans
     * `crm.view_all` lit ses propres fiches, jamais celle d'un collègue ; `crm.export` seul lui
     * rendait toutes les fiches de l'agence, nom, e-mail et téléphone compris.
     */
    public function test_staff_without_crm_view_all_exports_only_the_customers_his_list_shows(): void
    {
        $membre = $this->adminWithout($this->agencyA, Capability::CrmViewAll);
        $sienne = Customer::factory()->create(['agency_id' => $this->agencyA->id, 'added_by_id' => $membre->id, 'email' => 'sienne@agence-a.test']);
        $this->actingAs($membre, 'sanctum');

        $customers = $this->export('customers');
        $this->assertStringContainsString($sienne->email, $customers);
        $this->assertStringNotContainsString($this->tenantA->email, $customers);
        $this->assertSame([$sienne->id], collect($this->apiGet('/api/customers?per_page=100')->assertOk()->json('data'))->pluck('id')->all());
    }

    /** TCK-3006 — même plafond pour les reversements (`ReversementsLisibles` : `payouts.create`). */
    public function test_staff_without_payouts_create_does_not_export_the_payouts_his_list_refuses(): void
    {
        Payout::factory()->create(['agency_id' => $this->agencyA->id, 'reference_number' => 'PO-CIBLE-A']);
        $this->actingAs($this->adminWithout($this->agencyA, Capability::PayoutsCreate), 'sanctum');

        $this->assertStringNotContainsString('PO-CIBLE-A', $this->export('payouts'));
        $this->assertSame([], $this->apiGet('/api/payouts?per_page=100')->assertOk()->json('data'));
    }

    public function test_agency_staff_never_export_the_properties_of_another_agency(): void
    {
        $foreign = Property::factory()->create([
            'agency_id' => $this->agencyB->id,
            'reference_number' => 'PROP-CIBLE-B',
        ]);

        $this->apiActingAsRole('agency_admin', ['agency' => $this->agencyA]);

        $properties = $this->export('properties');
        $this->assertStringNotContainsString($foreign->reference_number, $properties);
    }

    // ─── Propriétaire : ses biens, pas ceux de ses confrères ─────

    public function test_an_owner_exports_only_his_own_leases_and_payments(): void
    {
        $this->actingAs($this->ownerA, 'sanctum');
        $this->materializeRoleProfile($this->ownerA, 'owner', $this->agencyA);

        // Même agence, mais un autre bailleur : le propriétaire ne doit pas
        // voir les loyers de son confrère.
        $payments = $this->export('payments');
        $this->assertStringContainsString((string) self::AMOUNT_A, $payments);
        $this->assertStringNotContainsString((string) self::AMOUNT_A_OTHER, $payments);
        $this->assertStringNotContainsString((string) self::AMOUNT_B, $payments);
    }

    /**
     * Vérification adverse (verif-587, M4) — les BAUX, par valeur attendue : le test précédent
     * n'assertit que les paiements, et l'export des baux du bailleur ouvert à toute son agence
     * restait vert.
     */
    public function test_an_owner_exports_only_his_own_leases(): void
    {
        $this->actingAs($this->ownerA, 'sanctum');
        $this->materializeRoleProfile($this->ownerA, 'owner', $this->agencyA);

        $lines = $this->dataLines($this->export('leases'));
        $ids = array_map(static fn (string $line): int => (int) str_getcsv($line, escape: '\\')[0], $lines);

        $this->assertSame(
            Lease::query()->where('landlord_id', $this->ownerA->id)->pluck('id')->all(),
            $ids,
        );
        $this->assertCount(1, $ids);
    }

    /**
     * TCK-3018 — le bailleur qui est AUSSI locataire d'un autre bail de l'agence n'exporte pas ce bail :
     * l'export d'un bailleur est celui de ses biens ({@see BailleurDuBien}). Le plafond de la liste
     * (`BauxLisibles`, TCK-3006) lui laisse lire ce bail ; sans la borne du bailleur, il partait aussi.
     */
    public function test_an_owner_who_is_also_a_tenant_exports_only_the_leases_he_lets(): void
    {
        $this->actingAs($this->ownerA, 'sanctum');
        $this->materializeRoleProfile($this->ownerA, 'owner', $this->agencyA);
        $commeLocataire = Lease::factory()->active()->create([
            'agency_id' => $this->agencyA->id,
            'tenant_id' => Customer::factory()->create(['agency_id' => $this->agencyA->id, 'user_id' => $this->ownerA->id])->id,
            'property_id' => Property::factory()->create(['agency_id' => $this->agencyA->id])->id,
        ]);

        $ids = array_map(static fn (string $line): int => (int) str_getcsv($line, escape: '\\')[0], $this->dataLines($this->export('leases')));

        $this->assertNotContains($commeLocataire->id, $ids);
        $this->assertSame(Lease::query()->where('landlord_id', $this->ownerA->id)->pluck('id')->all(), $ids);
    }

    public function test_an_owner_exports_only_his_own_properties(): void
    {
        $this->actingAs($this->ownerA, 'sanctum');
        $this->materializeRoleProfile($this->ownerA, 'owner', $this->agencyA);

        $mine = Property::factory()->create([
            'agency_id' => $this->agencyA->id,
            'user_id' => $this->ownerA->id,
            'reference_number' => 'PROP-A-MIENNE',
        ]);
        $confrere = Property::factory()->create([
            'agency_id' => $this->agencyA->id,
            'reference_number' => 'PROP-A-CONFRERE',
        ]);

        $properties = $this->export('properties');
        $this->assertStringContainsString($mine->reference_number, $properties);
        $this->assertStringNotContainsString($confrere->reference_number, $properties);
    }

    public function test_an_owner_is_refused_the_crm_export(): void
    {
        // Le CRM est la propriété de l'agence, pas du bailleur. Le refus vient
        // du CONTRÔLEUR (`$isStaff` faux → 403) — la branche `'customer' =>
        // whereRaw('1 = 0')` de `scopeToActor` pour les propriétaires est donc
        // inatteignable par HTTP, et reste morte par construction.
        $this->actingAs($this->ownerA, 'sanctum');
        $this->materializeRoleProfile($this->ownerA, 'owner', $this->agencyA);

        $this->apiGet('/api/export/customers?format=csv')->assertForbidden();
    }

    // ─── Locataire : ses paiements, rien d'autre ─────────────────

    public function test_a_tenant_exports_only_his_own_payments(): void
    {
        $tenantUser = User::factory()->create();
        $this->tenantA->update(['user_id' => $tenantUser->id]);
        $this->actingAs($tenantUser, 'sanctum');

        $payments = $this->export('payments');
        $this->assertStringContainsString((string) self::AMOUNT_A, $payments);
        $this->assertStringNotContainsString((string) self::AMOUNT_A_OTHER, $payments);
        $this->assertStringNotContainsString((string) self::AMOUNT_B, $payments);
    }

    public function test_a_tenant_exports_only_his_own_leases(): void
    {
        $tenantUser = User::factory()->create();
        $this->tenantA->update(['user_id' => $tenantUser->id]);
        $this->actingAs($tenantUser, 'sanctum');

        $leases = $this->export('leases');
        $lines = $this->dataLines($leases);
        $this->assertCount(1, $lines, 'Un locataire ne doit exporter que SON bail.');
    }

    /**
     * TCK-2366 (P250.01) — un compte a une fiche client par agence : l'export en prenait une
     * seule, sans ordre, et taisait les baux et paiements de l'autre agence.
     */
    public function test_a_tenant_of_two_agencies_exports_the_leases_and_payments_of_both(): void
    {
        $tenantUser = User::factory()->create();
        $this->tenantA->update(['user_id' => $tenantUser->id]);
        $tenantB = Customer::factory()->create(['agency_id' => $this->agencyB->id, 'user_id' => $tenantUser->id]);
        $leaseB = Lease::factory()->active()->create([
            'agency_id' => $this->agencyB->id,
            'tenant_id' => $tenantB->id,
            'property_id' => Property::factory()->create(['agency_id' => $this->agencyB->id])->id,
        ]);
        $this->payment($leaseB, $tenantB, self::AMOUNT_B_TENANT);
        $this->actingAs($tenantUser, 'sanctum');

        $payments = $this->export('payments');
        $this->assertStringContainsString((string) self::AMOUNT_A, $payments);
        $this->assertStringContainsString((string) self::AMOUNT_B_TENANT, $payments);
        $this->assertStringNotContainsString((string) self::AMOUNT_B, $payments);
        $this->assertStringNotContainsString((string) self::AMOUNT_A_OTHER, $payments);

        $this->assertCount(2, $this->dataLines($this->export('leases')));
    }

    public function test_a_tenant_is_refused_the_crm_and_properties_exports(): void
    {
        $tenantUser = User::factory()->create();
        $this->tenantA->update(['user_id' => $tenantUser->id]);
        $this->actingAs($tenantUser, 'sanctum');

        $this->apiGet('/api/export/customers?format=csv')->assertForbidden();
        $this->apiGet('/api/export/properties?format=csv')->assertForbidden();
    }

    // ─── Aucun profil : rien du tout ─────────────────────────────

    public function test_a_user_without_any_profile_exports_zero_rows(): void
    {
        // Le défaut fail-closed de `scopeToActor` : ni super-admin, ni staff,
        // ni propriétaire, ni client → `whereRaw('1 = 0')`. Un compte
        // fraîchement créé ne doit pas aspirer la base.
        $this->actingAs(User::factory()->create(), 'sanctum');

        $this->assertSame([], $this->dataLines($this->export('payments')));
        $this->assertSame([], $this->dataLines($this->export('leases')));
    }

    // ─── Helpers ─────────────────────────────────────────────────

    private function payment(Lease $lease, Customer $payer, int $amount): LeasePayment
    {
        return LeasePayment::factory()->create([
            'lease_id' => $lease->id,
            'payer_id' => $payer->id,
            'amount' => $amount,
            'status' => PaymentStatus::Paid,
            'paid_at' => now(),
            'due_date' => now()->toDateString(),
        ]);
    }

    private function export(string $entity): string
    {
        return $this->apiGet("/api/export/{$entity}?format=csv")
            ->assertOk()
            ->streamedContent();
    }

    /**
     * Les lignes de DONNÉES du CSV, en-tête et lignes vides retirés.
     *
     * @return array<int,string>
     */
    private function dataLines(string $csv): array
    {
        $lines = array_values(array_filter(
            array_map('trim', preg_split('/\R/', $csv)),
            fn (string $line): bool => $line !== '',
        ));

        return array_values(array_slice($lines, 1));
    }
}
