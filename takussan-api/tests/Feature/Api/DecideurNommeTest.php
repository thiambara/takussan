<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Enums\KycDossierStatus;
use App\Models\Enums\ReviewStatus;
use App\Models\KycDossier;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\Review;
use App\Models\ServiceProviderBill;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Spatie\Activitylog\Models\Activity;
use Tests\ApiTestCase;

/**
 * TCK-3708 (P314.09) — qui a décidé d'une facture de prestataire, d'un avis ou d'un dossier KYC : nommé au seul
 * personnel de l'agence (à la seule console pour le KYC), et chaque décision laisse sa ligne au journal.
 */
class DecideurNommeTest extends ApiTestCase
{
    use RefreshDatabase;

    private Agency $agence;

    private User $admin;

    private User $bailleur;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agence = Agency::factory()->create();
        $this->admin = User::factory()->create(['first_name' => 'Awa', 'last_name' => 'Ndiaye']);
        $this->materializeRoleProfile($this->admin, 'agency_admin', $this->agence);
        $this->bailleur = User::factory()->create();
        $this->materializeRoleProfile($this->bailleur, 'owner', $this->agence);
        $this->bien = Property::factory()->create(['agency_id' => $this->agence->id, 'user_id' => $this->bailleur->id]);
    }

    private function facture(User $prestataire): ServiceProviderBill
    {
        $demande = MaintenanceRequest::withoutEvents(fn () => MaintenanceRequest::factory()->create([
            'property_id' => $this->bien->id, 'assigned_to' => $prestataire->id, 'status' => 'completed',
        ]));

        return ServiceProviderBill::query()->create([
            'maintenance_request_id' => $demande->id, 'agency_id' => $this->agence->id, 'property_id' => $this->bien->id,
            'provider_id' => $prestataire->id, 'reference_number' => 'SPB-'.$demande->id, 'amount' => 50_000,
            'currency' => 'XOF', 'status' => 'pending_validation',
        ]);
    }

    private function avis(ReviewStatus $statut = ReviewStatus::Pending): Review
    {
        return Review::factory()->create([
            'reviewable_type' => Property::class, 'reviewable_id' => $this->bien->id,
            'status' => $statut, 'is_approved' => $statut === ReviewStatus::Approved,
        ]);
    }

    public function test_une_facture_decidee_nomme_son_decideur_au_personnel_seul_et_se_journalise(): void
    {
        $prestataire = User::factory()->create();
        ServiceProviderProfile::factory()->create(['user_id' => $prestataire->id])->agencies()->attach($this->agence->id, [
            'status' => 'active', 'started_at' => now()->toDateString(),
            'agency_role_id' => DB::table('agency_roles')->where('agency_id', $this->agence->id)
                ->where('is_system', true)->where('base_profile_type', 'service_provider')->value('id'),
        ]);
        $validee = $this->facture($prestataire);
        $rejetee = $this->facture($prestataire);
        $decideur = ['id' => $this->admin->id, 'name' => 'Awa Ndiaye'];

        $this->actingAsApi($this->admin);
        $this->postJson("/api/service-provider-bills/{$validee->id}/validate", ['rechargeable_to_landlord' => true])
            ->assertOk()->assertJsonPath('data.decided_by', $decideur);
        $this->postJson("/api/service-provider-bills/{$rejetee->id}/reject", ['rejection_reason' => 'Montant trop haut.'])
            ->assertOk()->assertJsonPath('data.decided_by', $decideur);
        $lignes = $this->getJson('/api/service-provider-bills')->assertOk()->json('data');
        $this->assertSame([$decideur, $decideur], array_column($lignes, 'decided_by'));

        $ligne = Activity::query()->where('event', 'service_provider_bill.validated')->where('subject_id', $validee->id)->sole();
        $this->assertSame([$this->admin->id, true], [(int) $ligne->causer_id, $ligne->properties['rechargeable_to_landlord']]);
        $ligne = Activity::query()->where('event', 'service_provider_bill.rejected')->where('subject_id', $rejetee->id)->sole();
        $this->assertSame([$this->admin->id, 'Montant trop haut.'], [(int) $ligne->causer_id, $ligne->properties['rejection_reason']]);

        // Le nom ne coûte pas une requête par ligne.
        $requetes = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->getJson('/api/service-provider-bills')->assertOk();

            return count(DB::getQueryLog());
        };
        $pourDeux = $requetes();
        foreach (range(1, 4) as $_) {
            $this->facture($prestataire)->update(['status' => 'validated', 'validated_by_id' => User::factory()->create()->id]);
        }
        $this->assertLessThanOrEqual($pourDeux, $requetes());

        $this->actingAsApi($prestataire);
        $lu = $this->getJson("/api/service-provider-bills/{$rejetee->id}")->assertOk()->json('data');
        $this->assertArrayNotHasKey('decided_by', $lu);
        foreach ($this->getJson('/api/service-provider-bills')->assertOk()->json('data') as $lu) {
            $this->assertArrayNotHasKey('decided_by', $lu);
        }
    }

    public function test_un_membre_du_personnel_concerne_par_la_decision_ne_lit_pas_le_nom(): void
    {
        $autre = User::factory()->create();
        $facture = $this->facture($this->admin);
        $facture->update(['status' => 'validated', 'validated_by_id' => $autre->id]);
        $avis = $this->avis(ReviewStatus::Approved);
        $avis->update(['author_id' => $this->admin->id, 'approved_by_id' => $autre->id]);

        $this->actingAsApi($this->admin);
        $this->assertArrayNotHasKey('decided_by', $this->getJson("/api/service-provider-bills/{$facture->id}")->assertOk()->json('data'));
        $this->assertArrayNotHasKey('decided_by', $this->getJson('/api/reviews?filter[author_id]=me')->assertOk()->json('data.0'));
    }

    public function test_un_avis_tranche_nomme_son_decideur_au_personnel_seul_et_se_journalise(): void
    {
        $publie = $this->avis();
        $masque = $this->avis();
        $decideur = ['id' => $this->admin->id, 'name' => 'Awa Ndiaye'];

        $this->actingAsApi($this->admin);
        $this->patchJson("/api/reviews/{$publie->id}/moderate", ['decision' => 'approve'])->assertOk()->assertJsonPath('data.decided_by', $decideur);
        $this->patchJson("/api/reviews/{$masque->id}/moderate", ['decision' => 'hide', 'reason_code' => 'spam'])->assertOk()->assertJsonPath('data.decided_by', $decideur);
        $lu = collect($this->getJson('/api/reviews')->assertOk()->json('data'))->keyBy('id');
        $this->assertSame([$decideur, $decideur], [$lu[$publie->id]['decided_by'], $lu[$masque->id]['decided_by']]);

        $ligne = Activity::query()->where('event', 'review.published')->where('subject_id', $publie->id)->sole();
        $this->assertSame([$this->admin->id, 'approve', 'pending'], [(int) $ligne->causer_id, $ligne->properties['decision'], $ligne->properties['status_before']]);

        // Le personnel d'une autre agence lit l'avis publié, pas qui l'a publié.
        $voisin = User::factory()->create();
        $this->materializeRoleProfile($voisin, 'agency_admin', Agency::factory()->create());
        $this->actingAsApi($voisin);
        $this->assertArrayNotHasKey('decided_by', $this->getJson("/api/properties/{$this->bien->id}/reviews")->assertOk()->json('data.0'));

        // L'auteur de l'avis et le bailleur du bien : aucun nom.
        $this->actingAsApi($publie->author);
        foreach ($this->getJson('/api/reviews?filter[author_id]=me')->assertOk()->json('data') as $ligne) {
            $this->assertArrayNotHasKey('decided_by', $ligne);
        }
        $this->actingAsApi($this->bailleur);
        $avis = $this->getJson("/api/properties/{$this->bien->id}/reviews")->assertOk()->json('data');
        $this->assertNotEmpty($avis);
        $this->assertArrayNotHasKey('decided_by', $avis[0]);
        $this->assertArrayNotHasKey('decided_by', $this->getJson("/api/public/properties/{$this->bien->slug}/reviews")->assertOk()->json('data.0'));
    }

    public function test_un_dossier_kyc_nomme_son_decideur_a_la_console_seule(): void
    {
        $operateur = User::factory()->withTwoFactor()->create(['first_name' => 'Moussa', 'last_name' => 'Fall']);
        $this->materializeRoleProfile($operateur, 'super_admin');
        $dossier = KycDossier::query()->create([
            'subject_type' => Agency::class, 'subject_id' => $this->agence->id, 'status' => KycDossierStatus::Submitted, 'submitted_at' => now(),
        ]);

        $this->actingAsApi($operateur);
        $this->postJson("/api/admin/kyc/{$dossier->id}/reject", ['reason' => 'Pièce illisible.'])
            ->assertOk()->assertJsonPath('data.reviewer', ['id' => $operateur->id, 'name' => 'Moussa Fall']);
        $this->getJson('/api/admin/kyc')->assertOk()->assertJsonPath('data.0.reviewer.name', 'Moussa Fall');

        $this->actingAsApi($this->admin);
        $lu = $this->getJson("/api/agencies/{$this->agence->id}/kyc")->assertOk()->json('data');
        $this->assertSame('rejected', $lu['status']);
        $this->assertArrayNotHasKey('reviewer', $lu);
    }
}
