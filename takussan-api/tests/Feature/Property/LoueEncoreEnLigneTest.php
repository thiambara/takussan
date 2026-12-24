<?php

namespace Tests\Feature\Property;

use App\Models\Agency;
use App\Models\Enums\ContractType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PropertyStatus;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use App\Services\Model\LeaseService;
use App\Services\Pdf\DocumentPdfService;
use App\Services\Property\LoueEncoreEnLigne;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Support\FabriqueDemandesEtVisites;
use Tests\Support\FabriqueOccupation;

/**
 * TCK-3536 (P300.01) — {@see LoueEncoreEnLigne} : un bien en ligne sous un bail en vigueur. L'activation ne change pas
 * son statut ; le bail offre « Passer le bien en « Loué » » (`abilities.mark_property_rented`), la fiche et la liste du
 * personnel le signalent (`occupancy.to_mark_rented`).
 */
class LoueEncoreEnLigneTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use FabriqueDemandesEtVisites;
    use FabriqueOccupation;
    use RefreshDatabase;

    private Agency $agency;

    private User $admin;

    private User $owner;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo('2026-12-01 10:00:00');
        $this->agency = $this->agence();
        $this->admin = $this->agencyAdmin($this->agency);
        $this->owner = $this->bailleur($this->agency);
        $this->bien = $this->bienLoue($this->agency, $this->owner, 'F3 Mermoz', ['visibility' => 'public', 'published_at' => '2026-10-01 10:00:00']);
    }

    /** @param  array<string, mixed>  $attributs */
    private function bailDuBien(array $attributs = []): Lease
    {
        return $this->bail($this->bien, 'Awa Ndiaye', $attributs + ['start_date' => '2026-12-01', 'end_date' => '2027-11-30']);
    }

    /** Le signalement tel que la fiche ET la liste le servent à `$lecteur` : les deux doivent dire la même chose. */
    private function signale(User $lecteur): bool
    {
        $this->actingAsApi($lecteur);
        $fiche = $this->getJson("/api/properties/{$this->bien->id}?include=occupancy")->assertOk()->json('data.occupancy.to_mark_rented');
        $liste = $this->getJson('/api/properties?include=occupancy&fields[properties]=id,title')->assertOk()->json('data.0.occupancy.to_mark_rented');
        $this->assertIsBool($fiche);
        $this->assertSame($fiche, $liste);

        return $fiche;
    }

    private function gesteOffert(User $lecteur, Lease $bail): bool
    {
        $this->actingAsApi($lecteur);

        return $this->getJson("/api/leases/{$bail->id}")->assertOk()->json('data.abilities.mark_property_rented');
    }

    public function test_l_activation_ne_change_pas_le_statut_et_offre_le_geste(): void
    {
        Storage::fake(config('media-library.disk_name'));
        $this->mock(DocumentPdfService::class, fn ($mock) => $mock->shouldReceive('render')->andReturn('contrat'));
        $bail = $this->bailDuBien(['status' => LeaseStatus::Draft]);
        $this->assertFalse($this->signale($this->admin), 'aucun bail en vigueur : rien à signaler');
        $this->assertFalse($this->gesteOffert($this->owner, $bail));

        $this->actingAsApi($this->owner);
        $this->post("/api/leases/{$bail->id}/activate", ['contract' => UploadedFile::fake()->create('bail.pdf', 20, 'application/pdf')], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('data.status', 'active');

        $this->assertSame(PropertyStatus::Available, $this->bien->fresh()->status);
        $this->assertTrue($this->gesteOffert($this->admin, $bail));
        $this->assertTrue($this->signale($this->admin));

        // Le geste est celui du bien : fait, il retire la proposition et le signalement.
        $this->putJson("/api/properties/{$this->bien->id}/status", ['status' => 'rented'])->assertOk();
        $this->assertSame(PropertyStatus::Rented, $this->bien->fresh()->status);
        $this->assertFalse($this->gesteOffert($this->admin, $bail));
        $this->assertFalse($this->signale($this->admin));
    }

    /** Le bail que la signature du locataire active : la seconde voie, sans écran de l'agence. */
    public function test_l_activation_sans_l_agence_se_signale_aussi(): void
    {
        app(LeaseService::class)->activate($this->bailDuBien(['status' => LeaseStatus::Draft]));

        $this->assertTrue($this->signale($this->admin));
    }

    /** @param  array<string, mixed>  $bail */
    #[DataProvider('bauxDuBien')]
    public function test_le_signalement_suit_les_baux_en_vigueur(array $bail, bool $signale): void
    {
        $this->bailDuBien($bail);

        $this->assertSame($signale, $this->signale($this->admin));
    }

    /** @return array<string, array{array<string, mixed>, bool}> */
    public static function bauxDuBien(): array
    {
        return [
            'en cours' => [[], true],
            'à venir' => [['start_date' => '2027-01-15', 'end_date' => '2028-01-14'], true],
            'sans date de fin' => [['end_date' => null], true],
            'en préavis' => [['status' => LeaseStatus::Terminating, 'early_termination_effective_date' => '2027-01-31'], true],
            'préavis dont le départ est passé' => [['start_date' => '2026-01-01', 'status' => LeaseStatus::Terminating, 'early_termination_effective_date' => '2026-11-30'], false],
            'terme passé, pas encore dit échu' => [['start_date' => '2025-12-01', 'end_date' => '2026-11-30'], false],
            'en attente de signature' => [['status' => LeaseStatus::PendingSignature], false],
            'résilié' => [['status' => LeaseStatus::Terminated], false],
            'une vente' => [['type' => LeaseType::Sale, 'end_date' => null], false],
        ];
    }

    public function test_ni_un_renouvellement_ni_une_vente_ne_proposent_le_geste(): void
    {
        $parent = $this->bailDuBien(['status' => LeaseStatus::Renewed, 'start_date' => '2025-12-01', 'end_date' => '2026-11-30']);
        $renouvellement = $this->bailDuBien(['renewed_from_lease_id' => $parent->id]);
        $this->assertFalse($this->gesteOffert($this->admin, $renouvellement));
        // Le bien, lui, reste en ligne sous un bail : le signalement ne dépend pas de la façon dont le bail est né.
        $this->assertTrue($this->signale($this->admin));

        $renouvellement->delete();
        $this->assertFalse($this->gesteOffert($this->admin, $this->bailDuBien(['type' => LeaseType::Sale, 'sale_price' => 45_000_000])));
    }

    public function test_un_bien_en_vente_habite_garde_son_annonce_sans_signalement(): void
    {
        $this->bien->update(['contract_type' => ContractType::Sale->value, 'rent_period' => null]);
        $bail = $this->bailDuBien();

        $this->assertFalse($this->signale($this->admin));
        $this->assertFalse($this->gesteOffert($this->admin, $bail));
    }

    public function test_hors_ligne_rien_a_signaler(): void
    {
        $bail = $this->bailDuBien();
        $this->bien->update(['visibility' => 'private']);

        $this->assertFalse($this->signale($this->admin));
        $this->assertFalse($this->gesteOffert($this->admin, $bail));
    }

    /** Sans le droit de changer le statut, pas de geste ; et le signalement est celui du personnel. */
    public function test_le_locataire_n_a_pas_le_geste_et_le_bailleur_pas_le_signalement(): void
    {
        $locataire = User::factory()->create();
        $bail = $this->bailDuBien();
        $bail->tenant->update(['user_id' => $locataire->id]);

        $this->assertFalse($this->gesteOffert($locataire, $bail));
        $this->assertFalse($this->signale($this->owner));
    }
}
