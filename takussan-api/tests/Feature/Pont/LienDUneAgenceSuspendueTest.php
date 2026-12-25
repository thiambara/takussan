<?php

namespace Tests\Feature\Pont;

use App\Models\ActionLink;
use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\UserStatus;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\User;
use App\Notifications\LeaseSignatureCodeNotification;
use App\Services\Agency\AgenceDeLObjet;
use App\Services\Pont\GestesParLien;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Support\MaintenanceActors;
use Tests\Support\SceneDuLienDAction;
use Tests\Support\SuspensionDAgence;

/**
 * TCK-3607 (P295.01 ; ADR-0048, amendement du 2026-12-25, point 1) — le lien d'action ne contourne pas la suspension :
 * 423 `agency.suspended` à la lecture, au geste et à la demande de code, sans toucher ni l'objet ni le lien, qui ressert
 * après la levée.
 */
class LienDUneAgenceSuspendueTest extends ApiTestCase
{
    use MaintenanceActors;
    use RefreshDatabase;
    use SceneDuLienDAction;
    use SuspensionDAgence;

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
    public function test_le_geste_est_refuse_puis_accepte_apres_la_levee(string $geste): void
    {
        [$compte, $objet, $corps] = $this->scene($geste);
        [$jeton, $lien] = $this->lien($compte, $geste, $objet, '+221770007788');
        $agence = Agency::query()->findOrFail(app(AgenceDeLObjet::class)->pour($objet));
        $avant = $objet->fresh()->getAttributes();

        $this->suspendreParLaConsole($agence);
        $this->app['auth']->forgetGuards();
        $this->assertVerrouille($this->getJson("/api/a/{$jeton}"));
        $this->assertVerrouille($this->postJson("/api/a/{$jeton}", $corps));
        if ($geste === 'inventory.sign') {
            $this->assertVerrouille($this->postJson("/api/a/{$jeton}/code"));
            Notification::assertSentOnDemandTimes(LeaseSignatureCodeNotification::class, 0);
        }
        $this->assertSame($avant, $objet->fresh()->getAttributes());
        $etat = $lien->fresh();
        $this->assertSame([null, null, null], [$etat->opened_at, $etat->used_at, $etat->revoked_at]);

        $this->leverParLaConsole($agence);
        $this->app['auth']->forgetGuards();
        $this->getJson("/api/a/{$jeton}")->assertOk()->assertJsonPath('data.state', ActionLink::ETAT_OUVERT);
        if ($geste === 'inventory.sign') {
            $this->postJson("/api/a/{$jeton}/code")->assertOk();
            Notification::assertSentOnDemand(LeaseSignatureCodeNotification::class, function (LeaseSignatureCodeNotification $n, array $voies, AnonymousNotifiable $a) use (&$corps): bool {
                $corps['code'] = $n->code;

                return true;
            });
        }
        $this->postJson("/api/a/{$jeton}", $corps)->assertOk()->assertJsonPath('data.state', ActionLink::ETAT_FAIT);
        $this->assertNotNull($lien->fresh()->used_at);
    }

    private function assertVerrouille(TestResponse $reponse): void
    {
        $reponse->assertStatus(423)->assertJsonPath('code', 'agency.suspended')->assertJsonMissingPath('data');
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
