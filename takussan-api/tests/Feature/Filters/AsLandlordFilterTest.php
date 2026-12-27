<?php

namespace Tests\Feature\Filters;

use App\Http\Filters\AsLandlordFilter;
use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\VisitStatus;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\Task;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-3952 (P342.06) — `filter[as_landlord]=1` ({@see AsLandlordFilter}) sur les interventions et les
 * visites : le personnel aussi bailleur n'y lit que ses biens, là où sa portée rend toute l'agence.
 * TCK-3958 (P342.09) — la même règle sur les biens (liste et résumé), les baux et l'agenda (`as_landlord=1`).
 */
class AsLandlordFilterTest extends ApiTestCase
{
    use CreatesAgencyMembers;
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

    /**
     * Un bien de `$bailleur`, son bail, et ce que l'agenda en montre dans la semaine : séjour, visite, fin de bail,
     * intervention, et deux tâches de `$lecteur` (sur le bien, et sur son séjour). Visite et intervention sont
     * assignées à `$lecteur`, qui les suit comme agent quel que soit le bailleur.
     *
     * @return array{bien: int, bail: int, evenements: list<string>}
     */
    private function parcDe(User $bailleur, User $lecteur): array
    {
        $bien = Property::factory()->create(['user_id' => $bailleur->id, 'agency_id' => $this->agence->id]);
        $client = Customer::factory()->create(['agency_id' => $this->agence->id]);
        $bail = Lease::factory()->create([
            'property_id' => $bien->id, 'landlord_id' => $bailleur->id, 'agency_id' => $this->agence->id,
            'tenant_id' => $client->id, 'type' => LeaseType::ResidentialRent, 'status' => LeaseStatus::Active,
            'start_date' => now()->subYear()->toDateString(), 'end_date' => now()->addDays(4)->toDateString(), 'renewal_date' => null,
        ]);
        $sejour = Booking::factory()->create([
            'property_id' => $bien->id, 'customer_id' => $client->id, 'kind' => BookingKind::Stay, 'status' => BookingStatus::Confirmed,
            'start_date' => now()->addDay()->toDateString(), 'end_date' => now()->addDays(2)->toDateString(),
        ]);
        $visite = PropertyVisit::factory()->create([
            'property_id' => $bien->id, 'agent_id' => $lecteur->id, 'status' => VisitStatus::Scheduled, 'scheduled_at' => now()->addDays(2),
        ]);
        $intervention = MaintenanceRequest::factory()->create([
            'property_id' => $bien->id, 'assigned_to' => $lecteur->id, 'status' => MaintenanceStatus::Assigned, 'scheduled_at' => now()->addDays(3),
        ]);
        $taches = array_map(fn (Property|Booking $parent) => $this->tache($lecteur, $parent), [$bien, $sejour]);

        return ['bien' => $bien->id, 'bail' => $bail->id, 'evenements' => [
            "booking-{$sejour->id}", "visit-{$visite->id}", "lease_event-{$bail->id}-end", "maintenance-{$intervention->id}", ...$taches,
        ]];
    }

    private function tache(User $lecteur, Property|Booking|Customer|null $parent): string
    {
        $tache = Task::factory()->create([
            'assigned_to_id' => $lecteur->id, 'created_by_id' => $lecteur->id, 'due_at' => now()->addDays(2),
            'taskable_type' => $parent?->getMorphClass(), 'taskable_id' => $parent?->id,
        ]);

        return "task-{$tache->id}";
    }

    /** @return list<string> */
    private function agenda(array $entetes = [], string $filtre = ''): array
    {
        $types = implode('', array_map(fn (string $t) => "&types[]={$t}", ['booking', 'visit', 'task', 'lease_event', 'maintenance']));

        return collect($this->apiGet('/api/calendar?start_date='.now()->toDateString().'&end_date='.now()->addWeek()->toDateString().$types.$filtre, $entetes)
            ->assertOk()->json('data'))->pluck('key')->sort()->values()->all();
    }

    #[DataProvider('personnel')]
    public function test_biens_baux_et_agenda_du_personnel_aussi_bailleur(string $role): void
    {
        $double = $role === 'agent' ? $this->agencyAgentAndOwner($this->agence) : $this->agencyAdminAndOwner($this->agence);
        $sien = $this->parcDe($double, $double);
        $autre = $this->parcDe($this->autreBailleur(), $double);
        // Ni l'une ni l'autre ne tient à un de ses biens.
        $horsBien = [$this->tache($double, null), $this->tache($double, Customer::factory()->create(['agency_id' => $this->agence->id]))];
        $this->actingAs($double, 'sanctum');
        $entetes = ['X-Profile-Id' => 'owner:'.OwnerProfile::query()->where('user_id', $double->id)->sole()->id];
        $tri = fn (array ...$cles) => collect(array_merge(...$cles))->sort()->values()->all();

        $this->assertSame([$sien['bien']], $this->ids('/api/properties?filter[as_landlord]=1', $entetes));
        $this->apiGet('/api/properties/portfolio-summary?filter[as_landlord]=1', $entetes)->assertOk()->assertJsonPath('data.total', 1);
        $this->assertSame([$sien['bail']], $this->ids('/api/leases?filter[as_landlord]=1', $entetes));
        $this->assertSame($tri($sien['evenements']), $this->agenda($entetes, '&as_landlord=1'));

        // Sans le filtre, ou à `0`, la portée du personnel reste celle de l'agence.
        foreach (['', '0'] as $valeur) {
            $filtre = $valeur === '' ? '' : "filter[as_landlord]={$valeur}";
            $this->assertSame([$sien['bien'], $autre['bien']], $this->ids("/api/properties?{$filtre}", $entetes));
            $this->apiGet("/api/properties/portfolio-summary?{$filtre}", $entetes)->assertOk()->assertJsonPath('data.total', 2);
            $this->assertSame([$sien['bail'], $autre['bail']], $this->ids("/api/leases?{$filtre}", $entetes));
            $this->assertSame($tri($sien['evenements'], $autre['evenements'], $horsBien), $this->agenda($entetes, $valeur === '' ? '' : '&as_landlord=0'));
        }
    }

    public function test_l_agent_qui_a_saisi_un_bien_sans_en_etre_bailleur_n_en_lit_rien_sous_le_filtre(): void
    {
        $agent = $this->agencyAgent($this->agence);
        $saisi = $this->parcDe($agent, $agent);
        $this->actingAs($agent, 'sanctum');

        $this->assertSame([$saisi['bien']], $this->ids('/api/properties'));
        $this->assertSame([$saisi['bail']], $this->ids('/api/leases'));
        $this->assertCount(6, $this->agenda());

        $this->assertSame([], $this->ids('/api/properties?filter[as_landlord]=1'));
        $this->assertSame([], $this->ids('/api/leases?filter[as_landlord]=1'));
        $this->assertSame([], $this->agenda([], '&as_landlord=1'));
    }

    public function test_un_bailleur_locataire_ailleurs_ne_garde_que_le_bail_dont_il_est_le_bailleur(): void
    {
        $bailleur = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $bailleur->id, 'agency_id' => $this->agence->id]);
        $sien = $this->parcDe($bailleur, $bailleur);
        $autre = $this->parcDe($this->autreBailleur(), $bailleur);
        Lease::query()->findOrFail($autre['bail'])->tenant->forceFill(['user_id' => $bailleur->id])->save();
        $this->actingAs($bailleur, 'sanctum');

        $this->assertSame([$sien['bail'], $autre['bail']], $this->ids('/api/leases'));
        $this->assertSame([$sien['bail']], $this->ids('/api/leases?filter[as_landlord]=1'));
    }
}
