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
 *
 * TCK-3745 (P321.03) — à signer : à la soumission, chaque partie dont la signature manque ; après la première signature,
 * celle qui doit encore signer ; jamais l'auteur du geste.
 */
class InventoryNoticesTest extends TestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAvMBAOeufn4AAAAASUVORK5CYII=';

    private const DISPUTED = 'inventory.disputed';

    private const TO_SIGN = 'inventory.signature_requested';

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

    /** P374.05 — le locataire ou le bailleur conteste : l'avis dit lequel. */
    public function test_l_avis_de_contestation_dit_qui_conteste(): void
    {
        foreach ([[$this->tenantUser, $this->owner, 'le locataire'], [$this->owner, $this->tenantUser, 'le bailleur']] as [$auteur, $lecteur, $libelle]) {
            Inventory::query()->whereKey($this->inventory->id)->update(['status' => 'pending_signature']);
            $this->contester($auteur);

            $avis = AppNotification::query()->where('code', self::DISPUTED)->where('user_id', $lecteur->id)->latest('id')->firstOrFail();
            $this->assertStringContainsString("a été contesté par {$libelle}.", (string) $avis->body);
        }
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

    public function test_la_soumission_demande_leur_signature_aux_deux_parties(): void
    {
        $this->geste($this->author, 'submit');

        $this->assertAvises([$this->owner, $this->tenantUser], self::TO_SIGN);
        foreach ([$this->owner, $this->tenantUser] as $user) {
            Notification::assertSentTo($user, CodedNotification::class, fn (CodedNotification $n, array $channels) => $n->code->value === self::TO_SIGN
                && $n->target['path'] === "/app/inventories/{$this->inventory->id}"
                && $channels === ['mail']);
        }
    }

    public function test_le_bailleur_qui_soumet_lui_meme_n_est_pas_avise(): void
    {
        $this->materializeRoleProfile($this->owner, 'agency_admin', $this->agency);
        $this->inventory->forceFill(['conducted_by' => $this->owner->id])->save();

        $this->geste($this->owner, 'submit');

        $this->assertAvises([$this->tenantUser], self::TO_SIGN);
    }

    public function test_la_premiere_signature_demande_l_autre_et_la_derniere_ne_demande_rien(): void
    {
        $this->geste($this->author, 'submit');
        AppNotification::query()->delete();

        $this->signer($this->tenantUser, 'tenant');
        $this->assertAvises([$this->owner], self::TO_SIGN);

        $this->signer($this->owner, 'landlord');
        $this->assertAvises([$this->owner], self::TO_SIGN);
    }

    /** Signé d'abord depuis le brouillon, sans soumission : l'autre partie l'apprend aussi. */
    public function test_la_premiere_signature_d_un_brouillon_demande_l_autre(): void
    {
        $this->signer($this->owner, 'landlord');

        $this->assertAvises([$this->tenantUser], self::TO_SIGN);
    }

    public function test_une_nouvelle_soumission_apres_un_retour_en_brouillon_avise_de_nouveau(): void
    {
        $this->geste($this->author, 'submit');
        $this->signer($this->tenantUser, 'tenant');
        $this->geste($this->author, 'return-to-draft');
        AppNotification::query()->delete();

        $this->geste($this->author, 'submit');

        $this->assertAvises([$this->owner, $this->tenantUser], self::TO_SIGN);
    }

    private function contesterDepuisLaSignature(User $as): void
    {
        $this->inventory->forceFill(['status' => 'pending_signature'])->save();
        $this->contester($as);
    }
}
