<?php

namespace Tests\Feature\Pont;

use App\Models\ActionLink;
use App\Models\Customer;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\UserStatus;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\User;
use App\Services\Pont\GestesParLien;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Support\MaintenanceActors;
use Tests\Support\SceneDuLienDAction;

/**
 * TCK-3179 (P263.01, ADR-0132, amendement du 2026-12-23, point 3) — le lien d'action d'un compte qui ne peut pas ouvrir
 * de session rend le 410 d'un lien révoqué, à la lecture, au geste et à la demande de code, sans rien écrire ni montrer.
 * Il n'est pas révoqué : rétabli avant l'échéance, le compte s'en sert.
 */
class LienDUnCompteBloqueTest extends ApiTestCase
{
    use MaintenanceActors;
    use RefreshDatabase;
    use SceneDuLienDAction;

    private const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAvMBAOeufn4AAAAASUVORK5CYII=';

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->monterLaSceneDuLien();
    }

    /** @return array<string, array{0: string}> tout le registre : un geste ajouté sans scène ici fait échouer le test */
    public static function gestes(): array
    {
        return array_combine(GestesParLien::gestes(), array_map(fn (string $g) => [$g], GestesParLien::gestes()));
    }

    #[DataProvider('gestes')]
    public function test_bloque_le_lien_rend_410_sans_rien_ecrire_puis_ressert_une_fois_retabli(string $geste): void
    {
        [$compte, $objet, $corps] = $this->scene($geste);
        [$jeton, $lien] = $this->lien($compte, $geste, $objet, '+221770007788');
        $avant = $objet->fresh()->getAttributes();

        foreach ([UserStatus::Blocked, UserStatus::Deleted] as $statut) {
            $compte->forceFill(['status' => $statut])->save();
            foreach ([$this->getJson("/api/a/{$jeton}"), $this->postJson("/api/a/{$jeton}", $corps), $this->postJson("/api/a/{$jeton}")] as $reponse) {
                $reponse->assertStatus(410)->assertExactJson(['code' => 'action_link.revoked', 'message' => __('errors.action_link.revoked')]);
            }
        }

        $this->assertSame($avant, $objet->fresh()->getAttributes());
        $etat = $lien->fresh();
        $this->assertSame([null, null, null], [$etat->opened_at, $etat->used_at, $etat->revoked_at]);

        $compte->forceFill(['status' => UserStatus::Active])->save();
        $this->getJson("/api/a/{$jeton}")->assertOk()->assertJsonPath('data.gesture', $geste);
        if ($geste !== 'inventory.sign') {
            $this->postJson("/api/a/{$jeton}", $corps)->assertOk()->assertJsonPath('data.state', ActionLink::ETAT_FAIT);
        }
    }

    public function test_bloque_la_demande_de_code_rend_410_et_n_envoie_rien(): void
    {
        [$compte, $inventaire] = $this->scene('inventory.sign');
        [$jeton] = $this->lien($compte, 'inventory.sign', $inventaire, '+221770007788');
        $compte->forceFill(['status' => UserStatus::Blocked])->save();

        $this->postJson("/api/a/{$jeton}/code")->assertStatus(410)->assertJsonPath('code', 'action_link.revoked');

        Notification::assertNothingSent();
        $compte->forceFill(['status' => UserStatus::Active])->save();
        $this->postJson("/api/a/{$jeton}/code")->assertOk();
    }

    /** @return array{0: User, 1: Model, 2: array<string, mixed>} le compte du lien, l'objet, et le corps du geste */
    private function scene(string $geste): array
    {
        return match ($geste) {
            'property_visit.confirm' => [$this->bailleur, $this->visiteAConfirmer(), []],
            'maintenance_request.accept' => (function (): array {
                ['mr' => $mr, 'provider' => $prestataire] = $this->maintenanceScenario(MaintenanceStatus::Assigned);

                return [$prestataire, $mr, []];
            })(),
            'inventory.sign' => (function (): array {
                $locataire = User::factory()->create(['status' => UserStatus::Active]);
                $fiche = Customer::factory()->create(['user_id' => $locataire->id]);
                $bail = Lease::factory()->create(['property_id' => $this->bien->id, 'landlord_id' => $this->bailleur->id, 'tenant_id' => $fiche->id]);

                return [$locataire, Inventory::factory()->pendingSignature()->create([
                    'lease_id' => $bail->id, 'property_id' => $this->bien->id, 'tenant_id' => $fiche->id, 'conducted_by' => $this->bailleur->id,
                ]), ['signature' => self::SIGNATURE, 'code' => '000000']];
            })(),
        };
    }
}
