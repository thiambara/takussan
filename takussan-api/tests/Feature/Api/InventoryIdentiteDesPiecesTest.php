<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\InventoryStatus;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use App\Services\Inventory\InventorySignatureService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\View;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

/**
 * TCK-3812 (P330.02) — chaque pièce et chaque élément d'un état des lieux porte un identifiant, que la
 * photo garde : un renommage ne détache plus la photo, une pièce retirée laisse la sienne sous « Autres
 * photos », et un état des lieux d'avant, déjà soumis ou signé, reste tel quel.
 */
class InventoryIdentiteDesPiecesTest extends TestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Lease $lease;

    private User $agent;

    protected function setUp(): void
    {
        parent::setUp();
        $agency = Agency::factory()->create();
        $owner = User::factory()->withOwnerProfile($agency)->create();
        $property = Property::factory()->create(['user_id' => $owner->id, 'agency_id' => $agency->id]);
        $this->lease = Lease::factory()->create([
            'property_id' => $property->id,
            'landlord_id' => $owner->id,
            'tenant_id' => Customer::factory()->create()->id,
            'agency_id' => $agency->id,
        ]);
        $this->agent = $this->agencyAgent($agency);
        Sanctum::actingAs($this->agent);
    }

    public function test_une_photo_suit_sa_piece_et_son_element_renommes_jusqu_au_pdf(): void
    {
        $fiche = $this->creer();
        $this->photographier($fiche['id'], ['room_id' => $fiche['rooms'][0]['id'], 'element_id' => $fiche['rooms'][0]['elements'][0]['id']]);

        $pieces = $fiche['rooms'];
        $pieces[0]['name'] = 'Chambre parentale';
        $pieces[0]['elements'][0]['label'] = 'Mur nord';
        $this->enregistrer($fiche['id'], $pieces);

        $lue = $this->lire($fiche['id']);
        $this->assertSame($fiche['rooms'][0]['id'], $lue['rooms'][0]['id']);
        $this->assertSame('Chambre parentale', $lue['room_photos'][0]['room_name']);
        $this->assertSame('Mur nord', $lue['room_photos'][0]['photos'][0]['element_label']);
        $this->assertCount(2, $lue['room_photos'], 'aucun groupe sous l’ancien nom');

        $this->postJson("/api/inventories/{$fiche['id']}/submit")->assertOk();
        ['data' => $data, 'html' => $html] = $this->pdf($fiche['id']);
        $this->assertCount(1, $data['room_photos'][0]);
        $this->assertSame(1, substr_count($html, '<img src="data:image'));
        $this->assertStringNotContainsString('Autres photos', $html);
    }

    /** Un client d'avant n'envoie ni n'attend d'identifiant : le nom rapproche. */
    public function test_sans_identifiant_envoye_le_nom_garde_celui_de_la_piece(): void
    {
        $fiche = $this->creer();
        $this->photographier($fiche['id'], ['room_name' => 'Chambre', 'element_label' => 'Murs']);
        $sans = array_map(fn (array $p): array => [
            'name' => $p['name'], 'condition' => $p['condition'],
            'elements' => array_map(fn (array $e): array => ['label' => $e['label'], 'state' => 'usé'], $p['elements']),
        ], $fiche['rooms']);

        $rendues = $this->enregistrer($fiche['id'], $sans);

        $this->assertSame(array_column($fiche['rooms'], 'id'), array_column($rendues, 'id'));
        $this->assertSame($fiche['rooms'][0]['elements'][0]['id'], $rendues[0]['elements'][0]['id']);
        $this->assertCount(1, $this->lire($fiche['id'])['room_photos'][0]['photos']);
    }

    /** Un brouillon et une photo d'avant n'ont que des noms : l'identifiant lu s'en déduit, et le renommage tient. */
    public function test_un_brouillon_d_avant_garde_sa_photo_au_renommage(): void
    {
        $inventory = $this->davant(InventoryStatus::Draft);
        $lue = $this->lire($inventory->id);
        $this->assertArrayNotHasKey('id', $inventory->refresh()->rooms[0], 'lire n’écrit rien');

        $pieces = $lue['rooms'];
        $pieces[0]['name'] = 'Chambre parentale';
        $pieces[0]['elements'][0]['label'] = 'Mur nord';
        $this->enregistrer($inventory->id, $pieces);

        $groupe = $this->lire($inventory->id)['room_photos'][0];
        $this->assertSame('Chambre parentale', $groupe['room_name']);
        $this->assertSame('Mur nord', $groupe['photos'][0]['element_label']);
    }

    public function test_la_photo_d_une_piece_retiree_reste_et_s_imprime_a_part(): void
    {
        $fiche = $this->creer();
        $this->photographier($fiche['id'], ['room_id' => $fiche['rooms'][0]['id']]);
        $this->enregistrer($fiche['id'], [$fiche['rooms'][1]]);
        // Une autre pièce du même nom n'hérite pas de la photo de celle qui est partie.
        $this->enregistrer($fiche['id'], [$fiche['rooms'][1], ['id' => 'une-autre-chambre', 'name' => 'Chambre', 'condition' => 'good', 'elements' => []]]);

        $this->assertCount(1, Inventory::query()->findOrFail($fiche['id'])->getMedia('room_photos'));
        $this->postJson("/api/inventories/{$fiche['id']}/submit")->assertOk();
        ['data' => $data, 'html' => $html] = $this->pdf($fiche['id']);
        $this->assertCount(1, $data['other_photos']);
        $this->assertStringContainsString('Autres photos', $html);
        $this->assertSame(1, substr_count($html, '<img src="data:image'));
    }

    public function test_une_sortie_garde_ses_etats_d_entree_quand_la_piece_est_renommee(): void
    {
        $entree = $this->creer('usé');
        $this->photographier($entree['id'], ['room_id' => $entree['rooms'][0]['id'], 'element_id' => $entree['rooms'][0]['elements'][0]['id']]);
        Inventory::query()->findOrFail($entree['id'])->forceFill(['status' => InventoryStatus::Signed, 'signed_at' => now()])->save();
        $this->verifierLaSortieRenommee();
    }

    /** L'entrée signée avant ce ticket n'a pas d'identifiant et n'en reçoit pas ; la sortie s'y rapproche quand même. */
    public function test_une_sortie_renommee_se_rapproche_aussi_d_une_entree_d_avant(): void
    {
        $entree = $this->davant(InventoryStatus::Signed);
        $avant = $entree->refresh()->getRawOriginal('rooms');

        $this->verifierLaSortieRenommee();
        $this->assertSame($avant, $entree->refresh()->getRawOriginal('rooms'));
    }

    /** Déjà signé avant : ni la ligne, ni les empreintes, ni le document rendu ne changent. */
    public function test_un_etat_des_lieux_signe_avant_reste_tel_quel(): void
    {
        $inventory = $this->davant(InventoryStatus::Signed, 'Une pièce disparue');
        $signatures = app(InventorySignatureService::class);
        $avant = [$inventory->refresh()->getRawOriginal('rooms'), $signatures->legacyTraceabilityHash($inventory), $signatures->frozenTraceabilityHash($inventory)];

        $this->lire($inventory->id);
        ['html' => $html] = $this->pdf($inventory->id);

        $inventory = Inventory::query()->findOrFail($inventory->id);
        $this->assertSame($avant, [$inventory->getRawOriginal('rooms'), $signatures->legacyTraceabilityHash($inventory), $signatures->frozenTraceabilityHash($inventory)]);
        $this->assertStringNotContainsString('Autres photos', $html);
    }

    /** Un brouillon d'avant soumis sans être réenregistré reçoit ses identifiants tant qu'il est un brouillon. */
    public function test_la_soumission_pose_les_identifiants_d_un_brouillon_d_avant(): void
    {
        $inventory = $this->davant(InventoryStatus::Draft, 'Une pièce disparue');

        $this->postJson("/api/inventories/{$inventory->id}/submit")->assertOk();

        $this->assertNotEmpty($inventory->refresh()->rooms[0]['id']);
        $this->assertStringContainsString('Autres photos', $this->pdf($inventory->id)['html']);
    }

    public function test_deux_pieces_ne_portent_pas_le_meme_identifiant(): void
    {
        $fiche = $this->creer();
        $pieces = $fiche['rooms'];
        $pieces[1]['id'] = $pieces[0]['id'];

        $this->patchJson("/api/inventories/{$fiche['id']}", ['rooms' => $pieces])->assertUnprocessable()->assertJsonValidationErrors(['rooms.0.id']);
        $this->post("/api/inventories/{$fiche['id']}/room-photos", ['room_id' => 'inconnue-ici', 'photos' => [UploadedFile::fake()->image('x.jpg')]], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors(['room_id']);
    }

    public function test_la_commande_compte_les_etats_des_lieux_figes_dont_une_photo_n_a_plus_de_piece(): void
    {
        $touche = $this->davant(InventoryStatus::Signed, 'Une pièce disparue');
        $this->davant(InventoryStatus::Signed);
        $this->davant(InventoryStatus::Draft, 'Une pièce disparue');

        $this->assertSame(0, Artisan::call('inventories:count-orphan-photos'));
        $sortie = Artisan::output();
        $this->assertStringContainsString("#{$touche->id} signed: 1", $sortie);
        $this->assertStringContainsString('2 checked, 1 with photos of a missing room (1 photo)', $sortie);
        $this->assertStringNotContainsString('disparue', $sortie);
    }

    private function verifierLaSortieRenommee(): void
    {
        $sortie = $this->postJson('/api/inventories', ['lease_id' => $this->lease->id, 'type' => 'move_out'])->assertCreated()->json('data');
        $this->assertSame('usé', $sortie['rooms'][0]['elements'][0]['entry_state']);
        $photo = $sortie['rooms'][0]['elements'][0]['entry_photo_id'];
        $this->assertNotNull($photo);

        $pieces = $sortie['rooms'];
        $pieces[0]['name'] = 'Chambre parentale';
        $pieces[0]['elements'][0]['label'] = 'Mur nord';
        $rendues = $this->enregistrer($sortie['id'], $pieces);

        $this->assertSame('usé', $rendues[0]['elements'][0]['entry_state'] ?? null);
        $this->assertSame($photo, $rendues[0]['elements'][0]['entry_photo_id'] ?? null);
    }

    /** @return array<string, mixed> */
    private function creer(string $etat = 'bon'): array
    {
        return $this->postJson('/api/inventories', [
            'lease_id' => $this->lease->id,
            'type' => 'move_in',
            'general_condition' => 'good',
            'rooms' => self::pieces($etat),
        ])->assertCreated()->json('data');
    }

    /** @return list<array<string, mixed>> */
    private static function pieces(string $etat): array
    {
        return [
            ['name' => 'Chambre', 'condition' => 'good', 'elements' => [['label' => 'Murs', 'state' => $etat]]],
            ['name' => 'Cuisine', 'condition' => 'good', 'elements' => [['label' => 'Évier', 'state' => 'bon']]],
        ];
    }

    /** Un état des lieux écrit avant les identifiants, avec une photo qui n'a que le nom de sa pièce. */
    private function davant(InventoryStatus $status, string $pieceDeLaPhoto = 'Chambre'): Inventory
    {
        $inventory = Inventory::factory()->create([
            'lease_id' => $this->lease->id,
            'property_id' => $this->lease->property_id,
            'tenant_id' => $this->lease->tenant_id,
            'conducted_by' => $this->agent->id,
            'type' => 'move_in',
            'status' => $status,
            'signed_at' => $status === InventoryStatus::Signed ? now() : null,
            'rooms' => self::pieces('usé'),
        ]);
        $inventory->addMedia(UploadedFile::fake()->image('murs.jpg', 20, 20))
            ->withCustomProperties(['room_name' => $pieceDeLaPhoto, 'element_label' => 'Murs'])
            ->toMediaCollection('room_photos');

        return $inventory;
    }

    /** @param  array<string, string>  $cible */
    private function photographier(int $id, array $cible): void
    {
        $this->post("/api/inventories/{$id}/room-photos", [...$cible, 'photos' => [UploadedFile::fake()->image('p.jpg', 20, 20)]], ['Accept' => 'application/json'])->assertOk();
    }

    /**
     * @param  list<array<string, mixed>>  $pieces
     * @return list<array<string, mixed>>
     */
    private function enregistrer(int $id, array $pieces): array
    {
        return $this->patchJson("/api/inventories/{$id}", ['rooms' => $pieces])->assertOk()->json('data.rooms');
    }

    /** @return array<string, mixed> */
    private function lire(int $id): array
    {
        return $this->getJson("/api/inventories/{$id}")->assertOk()->json('data');
    }

    /** @return array{data: array<string, mixed>, html: string} */
    private function pdf(int $id): array
    {
        Inventory::query()->findOrFail($id)->forceFill(['status' => InventoryStatus::Signed, 'tenant_signed' => true, 'owner_signed' => true])->save();
        $data = [];
        View::composer('pdf.inventories.report', function ($view) use (&$data): void {
            $data = $view->getData();
        });
        $this->get("/api/inventories/{$id}/pdf", ['Accept-Language' => 'fr'])->assertOk();

        return ['data' => $data, 'html' => html_entity_decode(View::make('pdf.inventories.report', $data)->render(), ENT_QUOTES)];
    }
}
