<?php

namespace Tests\Feature\Property;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Lease;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Agency\AgentPortfolio;
use App\Services\Model\LeaseService;
use App\Services\Property\BailleurDuBien;
use App\Services\Property\GestesDuBien;
use App\Services\Property\TitulaireALaSaisie;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\ApiTestCase;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-3982 (P342.01 ; ADR-0036, amendement du 2026-12-26, points 1 à 3) — le bien saisi par une personne à
 * la fois du personnel et bailleur garde la réponse à « à moi ou à l'agence » (`held_by_agency`). Gardé par
 * l'agence, il n'a pas de bailleur : ni portefeuille, ni relevé, ni droit de bailleur ; il se transmet à la
 * passation et se transfère.
 */
class BienGardeParLAgenceTest extends ApiTestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    private User $double;

    private User $admin;

    private User $bailleur;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->agency = $this->moneyAgency(['moderation_required' => false]);
        $this->double = $this->agencyAgentAndOwner($this->agency);
        $this->admin = $this->agencyAdmin($this->agency);
        $this->bailleur = $this->landlordOf($this->agency);
    }

    /** @param array<string, mixed> $corps */
    private function saisi(User $auteur, array $corps = []): Property
    {
        $id = $this->actingAsApi($auteur)->postJson('/api/properties', [
            'title' => 'Villa Ngor', 'type' => 'house', 'contract_type' => 'rent', 'price' => 300_000, ...$corps,
        ])->assertCreated()->json('data.id');

        return Property::query()->findOrFail($id);
    }

    private function transfere(Property $bien, User $vers)
    {
        return $this->actingAsApi($this->admin)->putJson("/api/properties/{$bien->id}/owner", ['owner_id' => $vers->id]);
    }

    public function test_sans_reponse_le_bien_du_double_est_a_l_agence(): void
    {
        $bien = $this->saisi($this->double);

        $this->assertTrue($bien->held_by_agency);
        $this->assertSame((int) $this->double->id, (int) $bien->user_id);
        $this->assertFalse(TitulaireALaSaisie::tenuParUnBailleur($bien));
        $this->assertFalse(BailleurDuBien::est($this->double, $bien->user_id, $bien->agency_id, $bien));
        $this->assertSame(0, BailleurDuBien::restreindre(Property::query(), $this->double)->count());
        $this->assertSame(1, app(AgentPortfolio::class)->inventory($this->agency, $this->double)['held_properties'] ?? null, 'compté à son départ');

        $this->transfere($bien, $this->bailleur)->assertOk();
        $bien->refresh();
        $this->assertSame((int) $this->bailleur->id, (int) $bien->user_id);
        $this->assertFalse($bien->held_by_agency, 'le transfert efface la marque');
    }

    public function test_a_moi_le_bien_est_le_sien_et_ne_se_transfere_pas(): void
    {
        $bien = $this->saisi($this->double, ['owner_id' => $this->double->id]);

        $this->assertFalse($bien->held_by_agency);
        $this->assertTrue(BailleurDuBien::est($this->double, $bien->user_id, $bien->agency_id, $bien));
        $this->assertSame(0, app(AgentPortfolio::class)->inventory($this->agency, $this->double)['held_properties'] ?? 0);
        $this->transfere($bien, $this->bailleur)->assertStatus(422)->assertJsonPath('code', 'property.owner_transfer_forbidden');
    }

    public function test_un_bailleur_parti_encore_du_personnel_saisit_pour_l_agence(): void
    {
        OwnerProfile::query()->where('user_id', $this->double->id)->update(['status' => OwnerProfileStatus::Inactive->value]);

        $bien = $this->saisi($this->double);

        $this->assertTrue($bien->held_by_agency);
        $this->transfere($bien, $this->bailleur)->assertOk();
    }

    public function test_l_agent_seul_et_le_bailleur_seul_ne_changent_pas(): void
    {
        $this->assertFalse($this->saisi($this->agencyAgent($this->agency))->held_by_agency);

        $propose = $this->saisi($this->bailleur);
        $this->assertFalse($propose->held_by_agency);
        $this->assertTrue(TitulaireALaSaisie::tenuParUnBailleur($propose));
    }

    public function test_un_lot_sous_un_bien_garde_ne_suit_que_son_auteur(): void
    {
        $immeuble = $this->saisi($this->double);

        $lot = $this->saisi($this->admin, ['parent_id' => $immeuble->id]);
        $this->assertSame((int) $this->admin->id, (int) $lot->user_id);
        $this->assertFalse($lot->held_by_agency);

        // Sous un bien À LUI, le lot du double naît à lui, sans question ; un bien gardé ne s'y rattache pas.
        $aLui = $this->saisi($this->double, ['owner_id' => $this->double->id]);
        $this->assertFalse($this->saisi($this->double, ['parent_id' => $aLui->id])->held_by_agency);
        $this->actingAsApi($this->double)->putJson("/api/properties/{$immeuble->id}", ['parent_id' => $aLui->id])
            ->assertStatus(422)->assertJsonPath('code', 'property.parent_owner_mismatch');
    }

    public function test_la_copie_d_un_bien_garde_est_a_l_agence_celle_d_un_bien_a_moi_est_a_moi(): void
    {
        $garde = $this->saisi($this->double);
        $aMoi = $this->saisi($this->double, ['owner_id' => $this->double->id]);

        foreach ([[$garde, true], [$aMoi, false]] as [$source, $marque]) {
            $copie = $this->actingAsApi($this->double)->postJson("/api/properties/{$source->id}/duplicate")->assertCreated()->json('data.id');
            $this->assertSame($marque, Property::query()->findOrFail($copie)->held_by_agency);
        }

        // L'administrateur simple copie un bien gardé : la copie est à son nom, sans marque, comme une saisie.
        $copie = $this->actingAsApi($this->admin)->postJson("/api/properties/{$garde->id}/duplicate")->assertCreated()->json('data.id');
        $this->assertFalse(Property::query()->findOrFail($copie)->held_by_agency);
    }

    public function test_la_marque_ne_s_ecrit_pas_par_la_requete(): void
    {
        $bien = $this->saisi($this->agencyAgent($this->agency), ['held_by_agency' => true]);
        $this->assertFalse($bien->held_by_agency);

        $garde = $this->saisi($this->double);
        $this->actingAsApi($this->double)->putJson("/api/properties/{$garde->id}", ['held_by_agency' => false, 'title' => 'Autre'])->assertOk();
        $this->assertTrue($garde->refresh()->held_by_agency);
    }

    public function test_le_bail_ne_du_bien_porte_la_meme_reponse(): void
    {
        foreach ([[[], true], [['owner_id' => $this->double->id], false]] as [$corps, $marque]) {
            $bien = $this->saisi($this->double, $corps);
            $bien->forceFill(['status' => PropertyStatus::Available])->save();

            $bail = app(LeaseService::class)->create($bien, $this->admin, [
                'property_id' => $bien->id,
                'type' => 'residential_rent',
                'tenant_id' => Customer::factory()->create(['agency_id' => $this->agency->id])->id,
                'start_date' => now()->startOfMonth()->toDateString(),
                'end_date' => now()->addYear()->toDateString(),
                'monthly_rent' => 300_000,
            ]);

            $this->assertSame((int) $this->double->id, (int) $bail->landlord_id);
            $this->assertSame($marque, (bool) $bail->refresh()->held_by_agency);
            $this->assertSame(! $marque, BailleurDuBien::est($this->double, $bail->landlord_id, $bail->agency_id, $bail));
        }
    }

    public function test_le_transfert_efface_la_marque_du_bail_brouillon_et_garde_celle_du_bail_actif(): void
    {
        $bien = $this->saisi($this->double);
        [$brouillon, $actif] = array_map(fn (LeaseStatus $s) => Lease::factory()->create([
            'property_id' => $bien->id, 'agency_id' => $this->agency->id, 'landlord_id' => $this->double->id,
            'status' => $s, 'held_by_agency' => true,
        ]), [LeaseStatus::Draft, LeaseStatus::Active]);

        // « Il est à moi » : le bien gardé se transfère aussi à son titulaire, bailleur actif.
        $this->transfere($bien, $this->double)->assertOk();

        $this->assertFalse($bien->refresh()->held_by_agency);
        $this->assertFalse($brouillon->refresh()->held_by_agency);
        $this->assertTrue($actif->refresh()->held_by_agency);
        $this->transfere($bien, $this->bailleur)->assertStatus(422);
    }

    /** Un attribut non chargé n'est pas « à lui » : la règle relit la colonne. */
    public function test_un_modele_charge_en_partie_relit_la_marque(): void
    {
        $bien = $this->saisi($this->double);
        $partiel = Property::query()->select(['id', 'user_id', 'agency_id'])->findOrFail($bien->id);

        $this->assertFalse(BailleurDuBien::est($this->double, $partiel->user_id, $partiel->agency_id, $partiel));
        $this->assertFalse(TitulaireALaSaisie::tenuParUnBailleur($partiel));
    }

    /**
     * L'agent suspendu reste bailleur : ses gestes valent sur le bien à lui, plus sur celui qu'il a saisi pour
     * l'agence. La liste juge une page par groupes ; les deux biens n'y sont pas le même groupe.
     */
    public function test_la_liste_ne_confond_pas_les_gestes_du_bien_a_lui_et_du_bien_garde(): void
    {
        $aLui = $this->saisi($this->double, ['owner_id' => $this->double->id]);
        $garde = $this->saisi($this->double);
        AgentProfile::query()->where('user_id', $this->double->id)->update(['status' => AgentProfileStatus::Suspended->value]);
        $lecteur = User::query()->findOrFail($this->double->id);

        $attendu = fn (Property $bien): bool => $lecteur->can('update', $bien->fresh());
        $this->assertTrue($attendu($aLui));
        $this->assertFalse($attendu($garde));

        foreach ([[$aLui, $garde], [$garde, $aLui]] as $ordre) {
            $gestes = app(GestesDuBien::class)->pourLaPage($lecteur, array_map(fn (Property $b): int => (int) $b->id, $ordre));
            $this->assertTrue($gestes[$aLui->id]['update']);
            $this->assertFalse($gestes[$garde->id]['update']);
        }
    }

    public function test_les_lectures_du_bailleur_ne_montrent_que_les_biens_a_lui(): void
    {
        $this->saisi($this->double, ['title' => 'Gardé']);
        $aMoi = $this->saisi($this->double, ['owner_id' => $this->double->id, 'title' => 'À moi']);
        $profil = OwnerProfile::query()->where('user_id', $this->double->id)->firstOrFail();

        $this->actingAsApi($this->double)->getJson('/api/dashboard/owner')
            ->assertOk()->assertJsonPath('data.portfolio.total', 1);
        $this->assertSame([$aMoi->id], $this->actingAsApi($this->double)->getJson('/api/properties?filter[as_landlord]=1&fields[properties]=id')
            ->assertOk()->json('data.*.id'));
        $this->assertSame([$aMoi->id], $this->actingAsApi($this->admin)->getJson("/api/properties?filter[owner_profile_id]={$profil->id}&fields[properties]=id")
            ->assertOk()->json('data.*.id'));
        $ligne = collect($this->actingAsApi($this->admin)->getJson('/api/owners')->assertOk()->json('data'))->firstWhere('id', $profil->id);
        $this->assertSame(1, $ligne['properties_count'] ?? null);
    }
}
