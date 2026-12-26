<?php

namespace Tests\Feature\Filters;

use App\Http\Filters\AsLandlordFilter;
use App\Models\Agency;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\VisitStatus;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;

/**
 * TCK-3952 (P342.06) — `filter[as_landlord]=1` ({@see AsLandlordFilter}) sur les interventions et les
 * visites : le personnel aussi bailleur n'y lit que ses biens, là où sa portée rend toute l'agence.
 */
class AsLandlordFilterTest extends ApiTestCase
{
    use RefreshDatabase;

    private const DEVIS = '/api/maintenance-requests?filter[status]=awaiting_owner';

    private const VISITES = '/api/property-visits?filter[status]=scheduled';

    private Agency $agence;

    protected function setUp(): void
    {
        parent::setUp();
        $this->agence = Agency::factory()->create();
    }

    /** @return array{int,int} le devis en attente et la visite à confirmer d'un bien de `$bailleur` */
    private function attenteSurUnBienDe(User $bailleur, ?User $demandeur = null): array
    {
        $bien = Property::factory()->create(['user_id' => $bailleur->id, 'agency_id' => $this->agence->id]);
        $devis = MaintenanceRequest::factory()->create([
            'property_id' => $bien->id,
            'requester_id' => ($demandeur ?? User::factory()->create())->id,
            'status' => MaintenanceStatus::AwaitingOwner,
        ]);
        $visite = PropertyVisit::factory()->create([
            'property_id' => $bien->id,
            'visitor_id' => ($demandeur ?? User::factory()->create())->id,
            'status' => VisitStatus::Scheduled,
            'scheduled_at' => now()->addDays(3),
        ]);

        return [$devis->id, $visite->id];
    }

    private function autreBailleur(): User
    {
        $autre = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $autre->id, 'agency_id' => $this->agence->id]);

        return $autre;
    }

    /** @return list<int> */
    private function ids(string $chemin, array $entetes = []): array
    {
        return collect($this->apiGet($chemin, $entetes)->assertOk()->json('data'))->pluck('id')->sort()->values()->all();
    }

    #[DataProvider('personnel')]
    public function test_le_personnel_aussi_bailleur_ne_lit_que_ses_biens(string $role): void
    {
        $double = $this->apiActingAsRole($role, ['agency' => $this->agence]);
        $this->materializeRoleProfile($double, 'owner', $this->agence);
        [$sonDevis, $saVisite] = $this->attenteSurUnBienDe($double);
        [$autreDevis, $autreVisite] = $this->attenteSurUnBienDe($this->autreBailleur());
        $profil = OwnerProfile::query()->where('user_id', $double->id)->sole();
        $entetes = ['X-Profile-Id' => "owner:{$profil->id}"];

        $this->assertSame([$sonDevis], $this->ids(self::DEVIS.'&filter[as_landlord]=1', $entetes));
        $this->assertSame([$saVisite], $this->ids(self::VISITES.'&filter[as_landlord]=1', $entetes));

        // Sans le filtre, ou à `0`, la portée du personnel reste celle de l'agence.
        foreach (['', '&filter[as_landlord]=0'] as $filtre) {
            $this->assertSame([$sonDevis, $autreDevis], $this->ids(self::DEVIS.$filtre, $entetes));
            $this->assertSame([$saVisite, $autreVisite], $this->ids(self::VISITES.$filtre, $entetes));
        }
    }

    /** @return array<string,array{string}> */
    public static function personnel(): array
    {
        return ['agent' => ['agent'], 'administrateur' => ['agency_admin']];
    }

    public function test_un_bien_saisi_par_un_agent_qui_n_est_pas_bailleur_n_est_pas_le_sien(): void
    {
        // Sans `agency_id` à la fabrique : `User` en tirerait un profil propriétaire.
        $agent = User::factory()->create();
        AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $this->agence->id]);
        $this->actingAs($agent, 'sanctum');
        [$devis, $visite] = $this->attenteSurUnBienDe($agent);

        $this->assertSame([$devis], $this->ids(self::DEVIS));
        $this->assertSame([$visite], $this->ids(self::VISITES));

        $this->assertSame([], $this->ids(self::DEVIS.'&filter[as_landlord]=1'));
        $this->assertSame([], $this->ids(self::VISITES.'&filter[as_landlord]=1'));
    }

    public function test_le_filtre_n_ouvre_rien_et_ecarte_ce_que_le_bailleur_lit_a_un_autre_titre(): void
    {
        $bailleur = $this->apiActingAsRole('owner', ['agency' => $this->agence]);
        [$sonDevis, $saVisite] = $this->attenteSurUnBienDe($bailleur);
        // Locataire et visiteur chez un autre : il lit ces lignes, mais pas comme bailleur.
        [$demande, $visite] = $this->attenteSurUnBienDe($this->autreBailleur(), $bailleur);

        $this->assertSame([$sonDevis, $demande], $this->ids(self::DEVIS));
        $this->assertSame([$saVisite, $visite], $this->ids(self::VISITES));
        $this->assertSame([$sonDevis], $this->ids(self::DEVIS.'&filter[as_landlord]=1'));
        $this->assertSame([$saVisite], $this->ids(self::VISITES.'&filter[as_landlord]=1'));
    }
}
