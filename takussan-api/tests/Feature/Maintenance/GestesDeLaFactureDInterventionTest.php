<?php

namespace Tests\Feature\Maintenance;

use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Models\Enums\PayoutStatus;
use App\Models\MaintenanceRequest;
use App\Models\Payout;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\ServiceProviderBill;
use App\Models\User;
use App\Services\Maintenance\GestesDeLaFactureDIntervention;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

/**
 * {@see GestesDeLaFactureDIntervention} (ADR-0139) — l'aptitude servie est le verdict du geste, sur la fiche
 * comme dans la liste (P257.12, TCK-3135).
 */
class GestesDeLaFactureDInterventionTest extends TestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    private User $prestataire;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->agence = $this->moneyAgency();
        $this->prestataire = User::factory()->create();
        $this->rendrePrestataire($this->prestataire);
    }

    private function rendrePrestataire(User $user): void
    {
        ServiceProviderProfile::factory()->create(['user_id' => $user->id])->agencies()->attach($this->agence->id, [
            'status' => 'active',
            'started_at' => now()->toDateString(),
            'agency_role_id' => DB::table('agency_roles')->where('agency_id', $this->agence->id)
                ->where('is_system', true)->where('base_profile_type', 'service_provider')->value('id'),
        ]);
    }

    /** @param  array<string, mixed>  $attributs */
    private function facture(string $statut, array $attributs = [], string $intervention = 'completed', ?User $prestataire = null): ServiceProviderBill
    {
        $prestataire ??= $this->prestataire;
        $demande = MaintenanceRequest::withoutEvents(fn () => MaintenanceRequest::factory()->create([
            'property_id' => Property::factory()->create(['agency_id' => $this->agence->id])->id,
            'assigned_to' => $prestataire->id,
            'status' => $intervention,
        ]));

        return ServiceProviderBill::query()->create([
            'maintenance_request_id' => $demande->id,
            'agency_id' => $this->agence->id,
            'property_id' => $demande->property_id,
            'provider_id' => $prestataire->id,
            'reference_number' => 'SPB-'.$demande->id,
            'amount' => 50_000,
            'currency' => 'XOF',
            'status' => $statut,
            ...$attributs,
        ]);
    }

    private function reversement(ServiceProviderBill $facture, PayoutStatus $statut): Payout
    {
        return Payout::query()->create([
            'service_provider_bill_id' => $facture->id,
            'agency_id' => $this->agence->id,
            'landlord_id' => $facture->provider_id,
            'payee_role' => 'service_provider',
            'reference_number' => 'PO-'.$facture->id,
            'status' => $statut->value,
            'gross_amount' => 50_000,
            'commission_amount' => 0,
            'net_amount' => 50_000,
            'currency' => 'XOF',
        ]);
    }

    /** @return array<string, ServiceProviderBill> */
    private function facturesDeTousLesEtats(User $adminPrestataire): array
    {
        $enReversement = $this->facture('validated');
        $this->reversement($enReversement, PayoutStatus::Pending);
        $reversementAnnule = $this->facture('validated');
        $this->reversement($reversementAnnule, PayoutStatus::Cancelled);

        return [
            'à valider' => $this->facture('pending_validation'),
            'à valider, travail contesté' => $this->facture('pending_validation', intervention: 'in_progress'),
            'à valider, du lecteur admin' => $this->facture('pending_validation', prestataire: $adminPrestataire),
            'validée' => $this->facture('validated'),
            'validée, travail contesté' => $this->facture('validated', intervention: 'in_progress'),
            'validée, du lecteur admin' => $this->facture('validated', prestataire: $adminPrestataire),
            'validée, en reversement' => $enReversement,
            'validée, reversement annulé' => $reversementAnnule,
            'validée, imputée au bailleur' => $this->facture('validated', ['imputed_payout_id' => $this->reversement($this->facture('paid'), PayoutStatus::Completed)->id]),
            'rejetée' => $this->facture('rejected'),
            'rejetée, du lecteur admin' => $this->facture('rejected', prestataire: $adminPrestataire),
            'rejetée, travail contesté, du lecteur admin' => $this->facture('rejected', intervention: 'in_progress', prestataire: $adminPrestataire),
            'payée' => $this->facture('paid'),
            'annulée' => $this->facture('cancelled'),
        ];
    }

    public function test_chaque_aptitude_est_le_verdict_du_geste_sur_la_fiche_et_dans_la_liste(): void
    {
        $admin = $this->agencyAdmin($this->agence);
        $adminPrestataire = $this->agencyAdmin($this->agence);
        $this->rendrePrestataire($adminPrestataire);
        $factures = $this->facturesDeTousLesEtats($adminPrestataire);

        $permis = [];
        $lecteurs = ['admin' => $admin, 'admin prestataire' => $adminPrestataire, 'sans payouts.create' => $this->agentWithout($this->agence, Capability::PayoutsCreate)];
        foreach ($lecteurs as $nom => $lecteur) {
            $this->actingWithStepUp($lecteur);
            // Sans les colonnes dont le verdict dépend : une liste réduite ne doit pas le changer.
            $liste = collect($this->getJson('/api/service-provider-bills?include=abilities&per_page=50&fields[service_provider_bills]=id')->assertOk()->json('data'))
                ->pluck('abilities', 'id');
            foreach ($factures as $etat => $facture) {
                $verdicts = [];
                foreach (['validate' => [], 'reject' => ['rejection_reason' => 'Non conforme'], 'pay' => [], 'recharge' => ['rechargeable_to_landlord' => true], 'submit' => []] as $geste => $corps) {
                    DB::beginTransaction();
                    $verdicts[$geste] = $this->postJson("/api/service-provider-bills/{$facture->id}/{$geste}", $corps)->isSuccessful();
                    DB::rollBack();
                }
                $this->assertSame($verdicts, $this->getJson("/api/service-provider-bills/{$facture->id}")->assertOk()->json('data.abilities'), "{$nom}, {$etat} : la fiche");
                $this->assertSame($verdicts, $liste[$facture->id], "{$nom}, {$etat} : la liste");
                $permis[$nom][$etat] = array_keys(array_filter($verdicts));
            }
        }

        // Des verdicts attendus en clair : sans eux, une API qui refuserait tout passerait.
        $this->assertSame(['validate', 'reject'], $permis['admin']['à valider']);
        $this->assertSame(['reject'], $permis['admin']['à valider, travail contesté']);
        $this->assertSame(['pay', 'recharge'], $permis['admin']['validée']);
        // TCK-3704 — un reversement au PRESTATAIRE ne fige pas la refacturation, un reversement au bailleur si.
        $this->assertSame(['recharge'], $permis['admin']['validée, en reversement']);
        $this->assertSame(['recharge'], $permis['admin']['payée']);
        $this->assertSame(['pay'], $permis['admin']['validée, imputée au bailleur']);
        $this->assertSame(['pay', 'recharge'], $permis['admin']['validée, reversement annulé']);
        $this->assertSame([], $permis['admin prestataire']['à valider, du lecteur admin']);
        $this->assertSame([], $permis['admin prestataire']['validée, du lecteur admin']);
        $this->assertSame(['submit'], $permis['admin prestataire']['rejetée, du lecteur admin']);
        $this->assertSame([], $permis['admin prestataire']['rejetée, travail contesté, du lecteur admin']);
        $this->assertSame([], $permis['admin']['rejetée, du lecteur admin']);
        $this->assertSame([], array_merge(...array_values($permis['sans payouts.create'])));
    }

    public function test_la_reponse_d_un_geste_porte_les_aptitudes_d_apres(): void
    {
        $this->actingWithStepUp($this->agencyAdmin($this->agence));

        $this->postJson("/api/service-provider-bills/{$this->facture('pending_validation')->id}/validate")->assertOk()
            ->assertJsonPath('data.abilities', ['validate' => false, 'reject' => false, 'pay' => true, 'recharge' => true, 'submit' => false]);
        $this->postJson("/api/service-provider-bills/{$this->facture('pending_validation')->id}/reject", ['rejection_reason' => 'Non'])->assertOk()
            ->assertJsonPath('data.abilities', ['validate' => false, 'reject' => false, 'pay' => false, 'recharge' => false, 'submit' => false]);
    }

    public function test_la_liste_ne_sert_les_aptitudes_que_demandees_et_sans_requete_par_ligne(): void
    {
        $this->actingWithStepUp($this->agencyAdmin($this->agence));
        $requetes = function (string $include): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $lignes = $this->getJson("/api/service-provider-bills?per_page=50{$include}")->assertOk()->json('data');
            $n = count(DB::getQueryLog());
            DB::disableQueryLog();
            $this->assertSame($include !== '', array_key_exists('abilities', $lignes[0]));

            return $n;
        };

        $this->facture('validated');
        $requetes('&include=abilities'); // la première requête remplit les caches du processus
        $surcout = $requetes('&include=abilities') - $requetes('');
        foreach (range(1, 5) as $_) {
            $this->facture('validated');
            $this->facture('pending_validation');
        }

        $this->assertSame($surcout, $requetes('&include=abilities') - $requetes(''));
    }
}
