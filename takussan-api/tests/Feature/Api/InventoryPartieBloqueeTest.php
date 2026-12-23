<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\UserStatus;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use App\Notifications\LeaseSignatureCodeNotification;
use App\Services\Pont\LiensDAction;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-3181 (P263.02) — une partie dont le compte est bloqué ne signe pas l'état des lieux : ni par son lien d'action, ni
 * sur l'appareil de l'agent. Aucun code ne part, aucune signature ne s'écrit ; l'agent lit que la personne ne peut pas
 * signer pour le moment, jamais qu'elle est bloquée ; rétablie, elle signe.
 */
class InventoryPartieBloqueeTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAvMBAOeufn4AAAAASUVORK5CYII=';

    private const NUMERO_DU_LIEN = '+221770007788';

    /** @var array<string, User> */
    private array $parties;

    private User $agent;

    private Inventory $inventaire;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $agence = Agency::factory()->create();
        $bailleur = User::factory()->withOwnerProfile($agence)->create(['phone' => '+221771112233', 'phone_verified_at' => now(), 'status' => UserStatus::Active]);
        $locataire = User::factory()->create(['phone' => '+221774445566', 'phone_verified_at' => now(), 'status' => UserStatus::Active]);
        $this->parties = ['tenant' => $locataire, 'landlord' => $bailleur];
        $bien = Property::factory()->create(['user_id' => $bailleur->id, 'agency_id' => $agence->id]);
        $fiche = Customer::factory()->create(['user_id' => $locataire->id]);
        $bail = Lease::factory()->create(['property_id' => $bien->id, 'landlord_id' => $bailleur->id, 'tenant_id' => $fiche->id, 'agency_id' => $agence->id]);
        $this->agent = $this->agencyAgent($agence);
        $this->inventaire = Inventory::factory()->pendingSignature()->create([
            'lease_id' => $bail->id, 'property_id' => $bien->id, 'tenant_id' => $fiche->id, 'conducted_by' => $this->agent->id,
        ]);
    }

    /** @return array<string, array{0: string}> */
    public static function roles(): array
    {
        return ['locataire' => ['tenant'], 'bailleur' => ['landlord']];
    }

    #[DataProvider('roles')]
    public function test_sur_place_ni_code_ni_signature_puis_l_un_et_l_autre_une_fois_retablie(string $role): void
    {
        $partie = $this->parties[$role];
        $this->bloquer($partie);
        Sanctum::actingAs($this->agent);

        $refus = $this->withHeaders(['Accept-Language' => 'fr'])->postJson($this->route('/sign/onsite-code'), ['party' => $role]);

        $refus->assertStatus(422)->assertExactJson(['code' => 'inventory_signature.signatory_unavailable', 'message' => 'Cette personne ne peut pas signer pour le moment.']);
        Notification::assertNothingSent();

        $this->retablir($partie);
        $this->postJson($this->route('/sign/onsite-code'), ['party' => $role])->assertStatus(202);
        $code = $this->codeEnvoyeA($partie);

        // Bloquée APRÈS l'envoi : le code, encore bon, ne sert pas, et n'est pas consommé.
        $this->bloquer($partie);
        $corps = ['role' => $role, 'signature' => self::SIGNATURE, 'code' => $code];
        $this->postJson($this->route('/sign'), $corps)->assertStatus(422)->assertJsonPath('code', 'inventory_signature.signatory_unavailable');
        $this->assertSame([false, false], $this->signatures());

        $this->retablir($partie);
        $this->postJson($this->route('/sign'), $corps)->assertOk();
        $this->assertSame([$role === 'tenant', $role === 'landlord'], $this->signatures());
    }

    #[DataProvider('roles')]
    public function test_par_le_lien_ni_code_ni_signature(string $role): void
    {
        $partie = $this->parties[$role];
        $emis = app(LiensDAction::class)->emettre($partie, 'inventory.sign', $this->inventaire, null, self::NUMERO_DU_LIEN);
        $this->bloquer($partie);

        $this->postJson("/api/a/{$emis['jeton']}/code")->assertStatus(410)->assertJsonPath('code', 'action_link.revoked');
        Notification::assertNothingSent();

        $this->retablir($partie);
        $this->postJson("/api/a/{$emis['jeton']}/code")->assertOk();
        $code = null;
        Notification::assertSentTo(new AnonymousNotifiable, LeaseSignatureCodeNotification::class, function (LeaseSignatureCodeNotification $n) use (&$code): bool {
            $code = $n->code;

            return true;
        });
        $this->bloquer($partie);
        $corps = ['signature' => self::SIGNATURE, 'code' => $code];
        $this->postJson("/api/a/{$emis['jeton']}", $corps)->assertStatus(410)->assertJsonPath('code', 'action_link.revoked');
        $this->assertSame([false, false], $this->signatures());

        $this->retablir($partie);
        $this->postJson("/api/a/{$emis['jeton']}", $corps)->assertOk();
        $this->assertSame([$role === 'tenant', $role === 'landlord'], $this->signatures());
    }

    private function bloquer(User $partie): void
    {
        $partie->forceFill(['status' => UserStatus::Blocked])->save();
    }

    private function retablir(User $partie): void
    {
        $partie->forceFill(['status' => UserStatus::Active])->save();
    }

    private function route(string $suite): string
    {
        return '/api/inventories/'.$this->inventaire->id.$suite;
    }

    /** @return array{0: bool, 1: bool} locataire, bailleur */
    private function signatures(): array
    {
        $etat = $this->inventaire->fresh();

        return [(bool) $etat->tenant_signed, (bool) $etat->owner_signed];
    }

    private function codeEnvoyeA(User $partie): string
    {
        $code = '';
        Notification::assertSentTo($partie, LeaseSignatureCodeNotification::class, function (LeaseSignatureCodeNotification $n) use (&$code): bool {
            $code = $n->code;

            return true;
        });

        return $code;
    }
}
