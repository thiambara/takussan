<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\Profiles\AgentProfile;
use App\Models\Property;
use App\Models\User;
use App\Notifications\CodedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

/**
 * Les avis de l'état des lieux hors du fil (cloche et e-mail), par les routes réelles.
 *
 * TCK-3741 (P321.01) — contesté : l'autre partie et l'auteur de l'état des lieux l'apprennent, à défaut de lui les
 * administrateurs actifs de l'agence ; jamais qui conteste, et jamais le motif.
 */
class InventoryNoticesTest extends TestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAvMBAOeufn4AAAAASUVORK5CYII=';

    private const DISPUTED = 'inventory.disputed';

    private Agency $agency;

    private User $owner;

    private User $tenantUser;

    private User $author;

    private User $admin;

    private Inventory $inventory;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();

        $this->agency = Agency::factory()->create();
        $this->owner = User::factory()->withOwnerProfile($this->agency)->create();
        $property = Property::factory()->create(['user_id' => $this->owner->id, 'agency_id' => $this->agency->id, 'title' => 'Villa Mermoz']);
        $this->tenantUser = User::factory()->create();
        $tenant = Customer::factory()->create(['user_id' => $this->tenantUser->id]);
        $lease = Lease::factory()->create([
            'property_id' => $property->id,
            'landlord_id' => $this->owner->id,
            'tenant_id' => $tenant->id,
            'agency_id' => $this->agency->id,
        ]);
        $this->author = $this->agencyAgent($this->agency);
        $this->admin = $this->agencyAdmin($this->agency);
        $this->inventory = Inventory::factory()->create([
            'lease_id' => $lease->id,
            'property_id' => $property->id,
            'tenant_id' => $tenant->id,
            'conducted_by' => $this->author->id,
        ]);
    }

    /** @param array<string, mixed> $body */
    private function geste(User $as, string $route, array $body = []): void
    {
        Sanctum::actingAs($as);
        $this->postJson("/api/inventories/{$this->inventory->id}/{$route}", $body)->assertOk();
    }

    private function signer(User $as, string $role): void
    {
        $this->geste($as, 'sign', ['role' => $role, 'signature' => self::SIGNATURE]);
    }

    private function contester(User $as): void
    {
        $this->geste($as, 'dispute', ['reason' => 'MOTIF-LIBRE sur la cuisine']);
    }

    /** @param list<User> $attendus */
    private function assertAvises(array $attendus, string $code): void
    {
        $this->assertSame(
            collect($attendus)->pluck('id')->sort()->values()->all(),
            AppNotification::query()->where('code', $code)->orderBy('user_id')->pluck('user_id')->all(),
            $code,
        );
    }

    public function test_conteste_par_le_locataire_avant_toute_signature(): void
    {
        $this->geste($this->author, 'submit');

        $this->contester($this->tenantUser);

        $this->assertAvises([$this->owner, $this->author], self::DISPUTED);
        foreach ([$this->owner, $this->author] as $user) {
            Notification::assertSentTo($user, CodedNotification::class, fn (CodedNotification $n, array $channels) => $n->code->value === self::DISPUTED
                && $n->target['path'] === "/app/inventories/{$this->inventory->id}"
                && $channels === ['mail']);
        }
        // Le motif est un texte libre sur une personne : la fiche le montre, l'avis jamais.
        $ligne = AppNotification::query()->where('code', self::DISPUTED)->first();
        $this->assertStringNotContainsString('MOTIF-LIBRE', $ligne->toJson());
        $this->assertStringContainsString('Villa Mermoz', $ligne->toJson());
    }

    public function test_conteste_par_le_bailleur_apres_les_deux_signatures(): void
    {
        $this->signer($this->tenantUser, 'tenant');
        $this->signer($this->owner, 'landlord');

        $this->contester($this->owner);

        $this->assertAvises([$this->tenantUser, $this->author], self::DISPUTED);
    }

    public function test_l_auteur_parti_laisse_l_avis_de_contestation_aux_administrateurs(): void
    {
        AgentProfile::query()->where('user_id', $this->author->id)->update(['status' => 'suspended']);

        $this->contesterDepuisLaSignature($this->tenantUser);

        $this->assertAvises([$this->owner, $this->admin], self::DISPUTED);
    }

    /** Un bailleur qui conduit l'état des lieux et le conteste lui-même : ni lui, ni un doublon. */
    public function test_le_bailleur_auteur_n_est_ni_avise_de_son_geste_ni_avise_deux_fois(): void
    {
        $this->materializeRoleProfile($this->owner, 'agency_admin', $this->agency);
        $this->inventory->forceFill(['conducted_by' => $this->owner->id])->save();

        $this->contesterDepuisLaSignature($this->owner);
        $this->assertAvises([$this->tenantUser], self::DISPUTED);
    }

    public function test_le_bailleur_auteur_n_est_avise_qu_une_fois(): void
    {
        $this->materializeRoleProfile($this->owner, 'agency_admin', $this->agency);
        $this->inventory->forceFill(['conducted_by' => $this->owner->id])->save();

        $this->contesterDepuisLaSignature($this->tenantUser);
        $this->assertAvises([$this->owner], self::DISPUTED);
    }

    private function contesterDepuisLaSignature(User $as): void
    {
        $this->inventory->forceFill(['status' => 'pending_signature'])->save();
        $this->contester($as);
    }
}
