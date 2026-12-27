<?php

namespace Tests\Feature\Api;

use App\Domain\Notifications\NotificationCode;
use App\Exceptions\ApiError;
use App\Models\Activity;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Enums\InventoryStatus;
use App\Models\Inventory;
use App\Models\User;
use App\Services\Model\InventoryService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Support\ScenesDeSalles;

/**
 * TCK-3553 (P289.02, ADR-0098, amendement du 2026-12-24 § 2) — tant que les deux parties n'ont pas signé, le PERSONNEL
 * de l'agence, dans l'espace ouvert, remet l'état des lieux en brouillon : la signature posée est effacée, son
 * signataire averti, le geste journalisé. Une partie ne le peut pas ; signé des deux côtés, plus personne.
 */
class InventoryRetourEnBrouillonTest extends ApiTestCase
{
    use CreatesAgencyMembers, RefreshDatabase, ScenesDeSalles;

    private const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAvMBAOeufn4AAAAASUVORK5CYII=';

    /** @var array<string, mixed> */
    private array $scene;

    private Inventory $etat;

    protected function setUp(): void
    {
        parent::setUp();

        $this->scene = $this->sceneDuBail();
        $this->etat = Inventory::factory()->pendingSignature()->create([
            'lease_id' => $this->scene['lease']->id,
            'property_id' => $this->scene['property']->id,
            'tenant_id' => $this->scene['customer']->id,
            'conducted_by' => $this->scene['agent']->id,
        ]);
    }

    private function signer(User $qui, string $role): void
    {
        Sanctum::actingAs($qui);
        $this->postJson("/api/inventories/{$this->etat->id}/sign", ['role' => $role, 'signature' => self::SIGNATURE])->assertOk();
    }

    private function remettre(User $qui): TestResponse
    {
        Sanctum::actingAs($qui);

        return $this->postJson("/api/inventories/{$this->etat->id}/return-to-draft");
    }

    private function peut(User $qui): bool
    {
        Sanctum::actingAs($qui);

        return $this->getJson("/api/inventories/{$this->etat->id}")->assertOk()->json('data.abilities.return_to_draft');
    }

    private function avis(User $qui): int
    {
        return AppNotification::query()->where('user_id', $qui->id)->where('code', NotificationCode::InventorySignatureWithdrawn->value)->count();
    }

    public function test_le_personnel_remet_en_brouillon_la_signature_est_effacee_son_signataire_averti_et_le_geste_journalise(): void
    {
        $this->signer($this->scene['tenant'], 'tenant');
        $signe = $this->etat->fresh();
        $this->assertTrue($this->peut($this->scene['agent']));

        $this->remettre($this->scene['agent'])->assertOk()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.tenant_signed', false)
            ->assertJsonPath('data.tenant_signed_at', null);

        $brouillon = $this->etat->fresh();
        foreach (Inventory::COLONNES_DES_SIGNATURES as $colonne) {
            $this->assertEmpty($brouillon->getAttributes()[$colonne], $colonne);
        }
        $this->assertSame(1, $this->avis($this->scene['tenant']));
        $this->assertSame(0, $this->avis($this->scene['landlord']));
        $this->assertSame(0, $this->avis($this->scene['agent']));

        $trace = Activity::query()->where('event', 'inventory_returned_to_draft')->sole();
        $this->assertSame($this->scene['agent']->id, $trace->causer_id);
        $this->assertSame($this->etat->id, (int) $trace->subject_id);
        // `assertEquals` : `jsonb` ne garde pas l'ordre des clés.
        $this->assertEquals([[
            'party' => 'tenant',
            'signer_id' => $this->scene['tenant']->id,
            'signed_at' => $signe->tenant_signed_at->toIso8601String(),
            'method' => 'drawn',
            'sha256' => $signe->tenant_signature_hash,
        ]], $trace->properties['removed_signatures']);
        $this->assertFalse($this->peut($this->scene['agent']));

        // Les deux parties signent ensuite de nouveau.
        Sanctum::actingAs($this->scene['agent']);
        $this->postJson("/api/inventories/{$this->etat->id}/submit")->assertOk();
        $this->signer($this->scene['tenant'], 'tenant');
        $this->signer($this->scene['landlord'], 'landlord');
        $this->assertSame(InventoryStatus::Signed, $this->etat->fresh()->status);
    }

    public function test_la_signature_posee_pour_le_bailleur_avertit_qui_a_signe(): void
    {
        $admin = $this->agencyAdmin($this->scene['agency']);
        $this->signer($admin, 'landlord');

        $this->remettre($this->scene['agent'])->assertOk()->assertJsonPath('data.owner_signed', false);

        $this->assertSame(1, $this->avis($admin));
        $this->assertSame('landlord', Activity::query()->where('event', 'inventory_returned_to_draft')->sole()->properties['removed_signatures'][0]['party']);
        $this->assertNull($this->etat->fresh()->owner_signed_by_user_id);
    }

    public function test_sans_signature_posee_il_revient_en_brouillon_sans_avertir_personne(): void
    {
        $this->remettre($this->scene['agent'])->assertOk()->assertJsonPath('data.status', 'draft');

        $this->assertSame(0, AppNotification::query()->where('code', NotificationCode::InventorySignatureWithdrawn->value)->count());
        $this->assertSame([], Activity::query()->where('event', 'inventory_returned_to_draft')->sole()->properties['removed_signatures']);
    }

    public function test_ni_une_partie_ni_une_autre_agence_ne_le_remettent_en_brouillon(): void
    {
        $this->signer($this->scene['tenant'], 'tenant');

        foreach (['tenant', 'landlord'] as $partie) {
            $this->assertFalse($this->peut($this->scene[$partie]), $partie);
            $this->remettre($this->scene[$partie])->assertForbidden();
        }
        $this->remettre($this->agencyAgent(Agency::factory()->create()))->assertForbidden();
        $this->assertTrue($this->etat->fresh()->tenant_signed);
    }

    public function test_le_personnel_de_deux_agences_n_agit_que_depuis_l_espace_de_celle_ci(): void
    {
        $autre = Agency::factory()->create();
        $double = $this->agencyAgent($this->scene['agency']);
        $ici = $double->agentProfiles()->where('agency_id', $this->scene['agency']->id)->sole();
        $ailleurs = $double->agentProfiles()->create(['agency_id' => $autre->id, 'status' => $ici->status]);
        $chemin = "/api/inventories/{$this->etat->id}/return-to-draft";
        Sanctum::actingAs($double);

        $this->postJson($chemin, [], ['X-Profile-Id' => "agent:{$ailleurs->id}"])->assertForbidden();
        $this->postJson($chemin, [], ['X-Profile-Id' => "agent:{$ici->id}"])->assertOk();
    }

    /** @return array<string, array{InventoryStatus}> */
    public static function etatsRefuses(): array
    {
        return ['signé' => [InventoryStatus::Signed], 'contesté' => [InventoryStatus::Disputed], 'déjà brouillon' => [InventoryStatus::Draft]];
    }

    #[DataProvider('etatsRefuses')]
    public function test_hors_de_l_attente_de_signature_le_geste_rend_409(InventoryStatus $statut): void
    {
        Inventory::query()->whereKey($this->etat->id)->update(['status' => $statut]);

        $this->assertFalse($this->peut($this->scene['agent']));
        $this->remettre($this->scene['agent'])->assertStatus(409)->assertJsonPath('code', 'inventory.cannot_return_to_draft');
        $this->assertSame($statut, $this->etat->fresh()->status);
    }

    public function test_signe_des_deux_cotes_409_et_rien_n_est_efface(): void
    {
        $this->signer($this->scene['tenant'], 'tenant');
        $this->signer($this->scene['landlord'], 'landlord');

        $this->remettre($this->scene['agent'])->assertStatus(409);
        $this->assertTrue($this->etat->fresh()->tenant_signed);
        $this->assertNotNull($this->etat->fresh()->traceability_hash);
    }

    /** La seconde signature arrivée entre la lecture et l'écriture l'emporte : l'état se juge sous le verrou. */
    public function test_l_etat_se_juge_sur_la_ligne_verrouillee(): void
    {
        $perime = Inventory::query()->findOrFail($this->etat->id);
        Inventory::query()->whereKey($this->etat->id)->update(['status' => InventoryStatus::Signed]);

        try {
            app(InventoryService::class)->returnToDraft($perime, $this->scene['agent']);
            $this->fail('Un état des lieux signé ne revient pas en brouillon.');
        } catch (ApiError $e) {
            $this->assertSame(409, $e->getStatusCode());
        }
        $this->assertSame(InventoryStatus::Signed, $this->etat->fresh()->status);
    }

    /** P367.01 — signer dit quel texte a été lu : remis en brouillon, corrigé et renvoyé, il est refusé, puis signé une fois relu. */
    public function test_signer_un_etat_des_lieux_corrige_depuis_la_lecture_est_refuse(): void
    {
        $lue = $this->lireLaVersion($this->scene['tenant']);

        $this->remettre($this->scene['agent'])->assertOk();
        $this->patchJson("/api/inventories/{$this->etat->id}", ['notes' => 'Porte d’entrée cassée, 150 000 F.'])->assertOk();
        $this->postJson("/api/inventories/{$this->etat->id}/submit")->assertOk();

        Sanctum::actingAs($this->scene['tenant']);
        $signature = ['role' => 'tenant', 'signature' => self::SIGNATURE];
        $this->postJson("/api/inventories/{$this->etat->id}/sign", $signature + ['expected_version' => $lue])
            ->assertStatus(409)->assertJsonPath('code', 'common.changed_since_read');
        $this->assertFalse($this->etat->fresh()->tenant_signed);

        $relue = $this->lireLaVersion($this->scene['tenant']);
        $this->assertNotSame($lue, $relue);
        $this->postJson("/api/inventories/{$this->etat->id}/sign", $signature + ['expected_version' => $relue])->assertOk();
    }

    /** P367.01 — remis en brouillon et renvoyé SANS changement, ou signé par l'autre partie : c'est le même texte. */
    /** P392.04 — le document signé disait « réalisé le 30 » et « signé le 27 ». */
    public function test_un_etat_des_lieux_prevu_pour_plus_tard_se_date_de_son_envoi(): void
    {
        foreach ([[now()->addDays(3), now()], [now()->subDays(2), now()->subDays(2)]] as [$prevu, $attendu]) {
            Inventory::query()->whereKey($this->etat->id)->update(['status' => InventoryStatus::Draft, 'conducted_at' => $prevu]);
            Sanctum::actingAs($this->scene['agent']);
            $this->postJson("/api/inventories/{$this->etat->id}/submit")->assertOk();
            $this->assertSame($attendu->toDateString(), $this->etat->fresh()->conducted_at->toDateString());
        }
    }

    public function test_la_version_tient_tant_que_le_contenu_ne_change_pas(): void
    {
        $lue = $this->lireLaVersion($this->scene['tenant']);
        $this->remettre($this->scene['agent'])->assertOk();
        $this->postJson("/api/inventories/{$this->etat->id}/submit")->assertOk();
        $this->signer($this->scene['landlord'], 'landlord');

        Sanctum::actingAs($this->scene['tenant']);
        $this->postJson("/api/inventories/{$this->etat->id}/sign", ['role' => 'tenant', 'signature' => self::SIGNATURE, 'expected_version' => $lue])
            ->assertOk()->assertJsonPath('data.status', 'signed');
    }

    /** P367.01 — sur place, le code ne part pas pour un contenu que l'écran ne montre plus. */
    public function test_le_code_sur_place_ne_part_pas_pour_un_contenu_change(): void
    {
        $this->scene['tenant']->forceFill(['phone' => '+221770001234', 'phone_verified_at' => now()])->save();
        $lue = $this->lireLaVersion($this->scene['agent']);
        $this->etat->update(['notes' => 'Autre texte']);

        $this->postJson("/api/inventories/{$this->etat->id}/sign/onsite-code", ['expected_version' => $lue])
            ->assertStatus(409)->assertJsonPath('code', 'common.changed_since_read');
    }

    private function lireLaVersion(User $qui): string
    {
        Sanctum::actingAs($qui);

        return (string) $this->getJson("/api/inventories/{$this->etat->id}")->assertOk()->json('data.content_version');
    }
}
