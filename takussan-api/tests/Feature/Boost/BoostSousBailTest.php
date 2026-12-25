<?php

namespace Tests\Feature\Boost;

use App\Models\Agency;
use App\Models\BoostProduct;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\BoostStatus;
use App\Models\Enums\CreditLotOrigin;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PropertyStatus;
use App\Models\Lease;
use App\Models\Property;
use App\Models\PropertyBoost;
use App\Models\User;
use App\Services\Credits\CreditLedger;
use App\Services\Model\LeaseService;
use App\Services\Pdf\DocumentPdfService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Support\FabriqueDemandesEtVisites;
use Tests\Support\FabriqueOccupation;

/**
 * TCK-3608 (P300.04, ADR-0061 § 8) — mettre en avant un bien qu'un bail tient : la lecture qui précède l'achat le dit,
 * l'achat reste possible, et seul le statut « Loué » rend les jours.
 */
class BoostSousBailTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use FabriqueDemandesEtVisites;
    use FabriqueOccupation;
    use RefreshDatabase;

    private Agency $agency;

    private User $admin;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo('2026-12-01 10:00:00');
        $this->agency = $this->agence();
        $this->admin = $this->agencyAdmin($this->agency);
        $this->bien = $this->bienLoue($this->agency, $this->bailleur($this->agency), 'F3 Mermoz', ['visibility' => 'public', 'published_at' => '2026-10-01 10:00:00']);
        app(CreditLedger::class)->grant($this->agency, CreditLotOrigin::Welcome, 100, now()->addDays(180));
        $this->actingAsApi($this->admin);
    }

    /** @param  array<string, mixed>  $attributs */
    private function bailDuBien(array $attributs = []): Lease
    {
        return $this->bail($this->bien, 'Awa Ndiaye', $attributs + ['start_date' => '2026-12-01', 'end_date' => '2027-11-30']);
    }

    private function bailAnnonce(): ?array
    {
        $reponse = $this->getJson("/api/properties/{$this->bien->id}/boosts")->assertOk();
        $this->assertArrayHasKey('ongoing_lease', $reponse->json());

        return $reponse->json('ongoing_lease');
    }

    private function vedette(): PropertyBoost
    {
        $offre = BoostProduct::query()->where('kind', 'featured')->where('duration_days', 7)->sole();
        $id = $this->postJson("/api/properties/{$this->bien->id}/boosts", ['product_id' => $offre->id])->assertCreated()->json('data.id');

        return PropertyBoost::query()->findOrFail($id);
    }

    public function test_bail_en_cours_l_ecran_est_prevenu_et_l_achat_reste_possible(): void
    {
        $this->bailDuBien();

        $this->assertSame(['ends_on' => '2027-11-30', 'can_mark_rented' => true], $this->bailAnnonce());
        $this->assertSame(BoostStatus::Active, $this->vedette()->status);
    }

    public function test_agence_suspendue_l_ecran_n_offre_pas_le_geste_que_le_verrou_refuse(): void
    {
        $this->bailDuBien();
        $this->agency->forceFill(['status' => AgencyStatus::Suspended])->save();

        // Le bien n'est plus public : le bail n'est plus annoncé, et le geste avec lui.
        $this->assertNull($this->bailAnnonce());
        $this->putJson("/api/properties/{$this->bien->id}/status", ['status' => PropertyStatus::Rented->value])->assertStatus(423);
    }

    public function test_un_preavis_annonce_le_jour_du_depart_un_bail_sans_fin_aucun_jour(): void
    {
        $bail = $this->bailDuBien(['status' => LeaseStatus::Terminating, 'early_termination_effective_date' => '2027-02-15']);
        $this->assertSame('2027-02-15', $this->bailAnnonce()['ends_on']);

        $bail->forceFill(['status' => LeaseStatus::Active, 'early_termination_effective_date' => null, 'end_date' => null])->save();
        $this->assertSame(['ends_on' => null, 'can_mark_rented' => true], $this->bailAnnonce());
    }

    public function test_sans_bail_en_vigueur_rien_n_est_annonce(): void
    {
        $this->assertNull($this->bailAnnonce());

        foreach ([['status' => LeaseStatus::Draft], ['type' => LeaseType::Sale], ['start_date' => '2025-01-01', 'end_date' => '2026-11-30']] as $attributs) {
            $bail = $this->bailDuBien($attributs);
            $this->assertNull($this->bailAnnonce(), json_encode($attributs));
            $bail->delete();
        }
    }

    public function test_activer_le_bail_ne_rend_rien_passer_le_bien_loue_rend_les_jours(): void
    {
        $this->mock(DocumentPdfService::class, fn ($mock) => $mock->shouldReceive('render')->andReturn('contrat'));
        $vedette = $this->vedette();
        $this->assertSame(80, app(CreditLedger::class)->balance($this->agency));
        $this->travel(2)->days();

        $bail = $this->bailDuBien(['status' => LeaseStatus::Draft]);
        app(LeaseService::class)->activate($bail);

        $this->assertSame(LeaseStatus::Active, $bail->fresh()->status);
        $this->assertSame(BoostStatus::Active, $vedette->fresh()->status, 'la seule signature du bail ne rend rien');
        $this->assertSame(80, app(CreditLedger::class)->balance($this->agency));

        $this->putJson("/api/properties/{$this->bien->id}/status", ['status' => PropertyStatus::Rented->value])->assertOk();

        // 5 jours pleins restants sur 7, payés 20 : floor(20 × 5 / 7) = 14.
        $this->assertSame(BoostStatus::Refunded, $vedette->fresh()->status);
        $this->assertSame(94, app(CreditLedger::class)->balance($this->agency));
    }
}
