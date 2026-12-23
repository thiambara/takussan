<?php

namespace Tests\Feature\Documents;

use App\Models\Agency;
use App\Models\Document;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Inventory;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Model\DocumentShareLinkService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * TCK-1867 (P189.01) — `DocumentResource` sert les verdicts de `DocumentPolicy` pour l'appelant
 * (`update`, `share`, `delete`), sur le détail et sur la liste : la fiche et la bibliothèque n'ouvrent
 * plus « Nouvelle version », « Restaurer », « Partager » et « Supprimer » par la seule identité du
 * téléverseur, que l'API refuse au bailleur suspendu dans l'agence du porteur (TCK-587).
 */
class DocumentAbilitiesTest extends TestCase
{
    use RefreshDatabase;

    /** @return array<string, array{bool, bool}> */
    public static function cas(): array
    {
        return [
            'bailleur suspendu' => [true, false],
            'bailleur actif' => [false, true],
        ];
    }

    #[DataProvider('cas')]
    public function test_les_abilities_suivent_la_policy_sur_le_detail_et_la_liste(bool $suspendu, bool $attendu): void
    {
        $agency = Agency::factory()->create();
        $owner = User::factory()->withOwnerProfile($agency)->create();
        $property = Property::factory()->create(['user_id' => $owner->id, 'agency_id' => $agency->id]);
        $document = Document::factory()->create([
            'documentable_type' => Property::class,
            'documentable_id' => $property->id,
            'uploaded_by' => $owner->id,
        ]);

        if ($suspendu) {
            OwnerProfile::query()->where('user_id', $owner->id)->where('agency_id', $agency->id)
                ->update(['status' => OwnerProfileStatus::Blocked->value]);
        }

        Sanctum::actingAs($owner);
        // TCK-2759 — `set_visibility` ne s'offre que sur une fiche client : jamais sur un bien.
        // TCK-2729 5a — `manage_own_share_links` : le bailleur bloqué voit et révoque ses liens, sur la
        // fiche seule (faux sur la liste, où il ne se juge pas).
        $gestes = ['update' => $attendu, 'share' => $attendu, 'delete' => $attendu, 'manage_own_share_links' => false, 'set_visibility' => false];

        $this->getJson("/api/documents/{$document->id}")->assertOk()
            ->assertJsonPath('data.abilities', array_replace($gestes, ['manage_own_share_links' => $suspendu]));

        $this->getJson('/api/documents')->assertOk()
            ->assertJsonPath('data.0.id', $document->id)
            ->assertJsonPath('data.0.abilities', $gestes);

        // Le verdict servi est celui que l'API applique au geste.
        $this->postJson("/api/documents/{$document->id}/share", [])
            ->assertStatus($attendu ? 201 : 403);
    }

    /**
     * TCK-3206 (P260.09) — qui lit la pièce d'un état des lieux ne la publie pas : ni le personnel, ni le bailleur,
     * ni celui qui l'a déposée. Un lien créé avant cette règle, lui, se révoque encore.
     */
    public function test_le_partage_d_une_piece_d_etat_des_lieux_est_ferme_a_tous(): void
    {
        $agency = Agency::factory()->create();
        $owner = User::factory()->withOwnerProfile($agency)->create();
        $admin = User::factory()->create();
        AgencyAdminProfile::query()->create(['user_id' => $admin->id, 'agency_id' => $agency->id]);
        $agent = User::factory()->create();
        AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $agency->id]);
        $property = Property::factory()->create(['user_id' => $owner->id, 'agency_id' => $agency->id]);
        $document = Document::factory()->create([
            'documentable_type' => Inventory::class,
            'documentable_id' => Inventory::factory()->create(['property_id' => $property->id])->id,
            'uploaded_by' => $agent->id,
        ]);
        $lien = app(DocumentShareLinkService::class)->create($document, $agent);

        foreach ([$admin, $owner, $agent] as $user) {
            Sanctum::actingAs($user);
            $this->getJson("/api/documents/{$document->id}")->assertOk()->assertJsonPath('data.abilities.share', false);
            $this->postJson("/api/documents/{$document->id}/share", [])->assertForbidden();
        }

        $this->deleteJson("/api/documents/{$document->id}/share/{$lien->id}")->assertNoContent();
    }

    /**
     * TCK-2729 5a — le bailleur PARTI (`inactive`, ADR-0108 § 5) n'écrit rien : ni « Partager », ni ses
     * liens, que seul le bailleur bloqué garde (le cas `bailleur suspendu` ci-dessus).
     */
    public function test_le_bailleur_parti_ne_se_voit_offrir_aucun_lien(): void
    {
        $agency = Agency::factory()->create();
        $owner = User::factory()->withOwnerProfile($agency)->create();
        $property = Property::factory()->create(['user_id' => $owner->id, 'agency_id' => $agency->id]);
        $document = Document::factory()->create([
            'documentable_type' => Property::class,
            'documentable_id' => $property->id,
            'uploaded_by' => $owner->id,
        ]);
        OwnerProfile::query()->where('user_id', $owner->id)->update(['status' => OwnerProfileStatus::Inactive->value]);

        Sanctum::actingAs($owner);
        $this->getJson("/api/documents/{$document->id}")->assertOk()
            ->assertJsonPath('data.abilities.share', false)
            ->assertJsonPath('data.abilities.manage_own_share_links', false);
    }

    /**
     * Les verdicts de la liste ne coûtent pas une batterie de requêtes par ligne : le porteur est
     * préchargé et les profils du bailleur jugés une fois pour la page, dans une agence, là où
     * `ProListQueryBudgetTest` ne crée que des biens sans agence.
     */
    public function test_les_abilities_de_la_liste_coutent_autant_pour_douze_lignes_que_pour_deux(): void
    {
        $agency = Agency::factory()->create();
        $owner = User::factory()->withOwnerProfile($agency)->create();
        $ajouter = function (int $n) use ($agency, $owner): void {
            for ($i = 0; $i < $n; $i++) {
                $property = Property::factory()->create(['user_id' => $owner->id, 'agency_id' => $agency->id]);
                Document::factory()->create([
                    'documentable_type' => Property::class,
                    'documentable_id' => $property->id,
                    'uploaded_by' => $owner->id,
                ]);
            }
        };
        $requetes = function (int $lignes): array {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->getJson('/api/documents?per_page=20')->assertOk()->assertJsonCount($lignes, 'data')
                ->assertJsonPath('data.0.abilities.delete', true);
            $sql = array_column(DB::getQueryLog(), 'query');
            DB::disableQueryLog();

            return $sql;
        };

        Sanctum::actingAs($owner);
        $ajouter(2);
        $requetes(2);
        $deux = $requetes(2);
        $ajouter(10);

        $douze = $requetes(12);
        $avant = array_count_values($deux);
        $enPlus = [];
        foreach (array_count_values($douze) as $requete => $n) {
            if ($n !== ($avant[$requete] ?? 0)) {
                $enPlus[] = sprintf('%+d × %s', $n - ($avant[$requete] ?? 0), $requete);
            }
        }

        $this->assertSame(count($deux), count($douze), "Requêtes en plus :\n".implode("\n", $enPlus));
    }
}
