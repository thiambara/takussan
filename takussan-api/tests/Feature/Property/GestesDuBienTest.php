<?php

namespace Tests\Feature\Property;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyVisibility;
use App\Models\Enums\VisitStatus;
use App\Models\Lease;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Services\Property\GestesDuBien;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * P257.03 (ADR-0139) — chaque aptitude du bien égale au verdict du geste, sur la fiche comme sur la ligne
 * de liste. Le verdict vient de la ROUTE du geste, rejouée dans une transaction annulée : une règle écrite
 * deux fois (ici et dans la route) rougirait au premier écart.
 */
class GestesDuBienTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    private User $admin;

    private User $agent;

    private User $bailleur;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->agence = Agency::factory()->create();
        $this->admin = $this->agencyAdmin($this->agence);
        $this->agent = $this->agencyAgent($this->agence);
        $this->bailleur = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $this->bailleur->id, 'agency_id' => $this->agence->id]);
        // Les conditions de publication (coordonnées vérifiées) sont hors des aptitudes : remplies ici.
        foreach ([$this->admin, $this->agent, $this->bailleur] as $i => $compte) {
            $compte->forceFill(['phone' => '+22177123456'.$i, 'phone_verified_at' => now(), 'email_verified_at' => now()])->save();
        }
    }

    private function bien(User $titulaire, PropertyStatus $statut, PropertyVisibility $visibilite = PropertyVisibility::Private): Property
    {
        return Property::factory()->create([
            'agency_id' => $this->agence->id, 'user_id' => $titulaire->id, 'status' => $statut, 'visibility' => $visibilite,
        ]);
    }

    /** @return array<string, bool> */
    private function aptitudesDeLaFiche(User $lecteur, Property $bien): array
    {
        return array_intersect_key(
            $this->actingAsApi($lecteur)->getJson("/api/properties/{$bien->id}")->assertOk()->json('data.abilities'),
            array_flip(GestesDuBien::GESTES),
        );
    }

    /** @return array<string, bool> chaque geste joué par sa route, puis annulé */
    private function verdictsDesRoutes(User $lecteur, Property $bien): array
    {
        $uri = "/api/properties/{$bien->id}";
        $gestes = [
            'update' => fn (): TestResponse => $this->patchJson($uri, ['title' => 'Titre relu']),
            'duplicate' => fn (): TestResponse => $this->postJson("{$uri}/duplicate"),
            'change_status' => fn (): TestResponse => $this->putJson("{$uri}/status", ['status' => PropertyStatus::Unavailable->value]),
            'make_available' => fn (): TestResponse => $this->putJson("{$uri}/status", ['status' => PropertyStatus::Available->value]),
            'archive' => fn (): TestResponse => $this->putJson("{$uri}/status", ['status' => PropertyStatus::Archived->value]),
            'publish' => fn (): TestResponse => $this->postJson("{$uri}/publish", ['accept_terms' => true]),
            'unpublish' => fn (): TestResponse => $this->postJson("{$uri}/unpublish"),
            'delete' => fn (): TestResponse => $this->deleteJson($uri),
        ];

        return array_map(function (callable $geste) use ($lecteur): bool {
            $this->actingAsApi($lecteur);
            DB::beginTransaction();
            $reponse = $geste();
            DB::rollBack();
            $this->assertContains($reponse->status(), [200, 201, 204, 403, 422], $reponse->getContent());

            return $reponse->isSuccessful();
        }, $gestes);
    }

    public function test_chaque_aptitude_est_le_verdict_du_geste_sur_la_fiche_et_dans_la_liste(): void
    {
        $biens = [
            'saisi par l’admin, disponible' => $this->bien($this->admin, PropertyStatus::Available, PropertyVisibility::Public),
            'saisi par l’admin, brouillon' => $this->bien($this->admin, PropertyStatus::Draft),
            'saisi par l’agent, brouillon' => $this->bien($this->agent, PropertyStatus::Draft),
            'saisi par l’agent, loué' => $this->bien($this->agent, PropertyStatus::Rented),
            'saisi par l’agent, vendu' => $this->bien($this->agent, PropertyStatus::Sold, PropertyVisibility::Public),
            'au bailleur, brouillon' => $this->bien($this->bailleur, PropertyStatus::Draft),
            'réservé' => $this->bien($this->admin, PropertyStatus::Available),
            'visité demain' => $this->bien($this->admin, PropertyStatus::Available),
            'sous bail' => $this->bien($this->admin, PropertyStatus::Available),
            // TCK-4090 (P279.09) — « Publier » s'offrait à côté du bandeau « retiré par la plateforme ».
            'retiré par la plateforme' => $this->bien($this->admin, PropertyStatus::Rejected),
        ];
        DB::table('properties')->where('id', $biens['retiré par la plateforme']->id)->update(['platform_hold_at' => now()]);
        Booking::factory()->create(['property_id' => $biens['réservé']->id, 'agency_id' => $this->agence->id, 'status' => BookingStatus::Confirmed]);
        Lease::factory()->create(['property_id' => $biens['sous bail']->id, 'agency_id' => $this->agence->id, 'status' => LeaseStatus::Active]);
        PropertyVisit::factory()->create(['property_id' => $biens['visité demain']->id, 'status' => VisitStatus::Scheduled, 'scheduled_at' => now()->addDay()]);

        $verdicts = [];
        foreach (['admin' => $this->admin, 'agent' => $this->agent, 'bailleur' => $this->bailleur] as $acteur => $lecteur) {
            // Sans les colonnes dont le verdict dépend.
            $lignes = collect($this->actingAsApi($lecteur)->getJson('/api/properties?include=abilities&fields[properties]=id,title&per_page=50')->assertOk()->json('data'))->keyBy('id');
            $lus = 0;
            foreach ($biens as $nom => $bien) {
                if ($this->actingAsApi($lecteur)->getJson("/api/properties/{$bien->id}")->status() !== 200) {
                    continue;
                }
                $lus++;
                $attendu = $this->verdictsDesRoutes($lecteur, $bien);
                $this->assertSame($attendu, $this->aptitudesDeLaFiche($lecteur, $bien), "la fiche — {$acteur}, bien {$nom}");
                $this->assertSame($attendu, $lignes[$bien->id]['abilities'] ?? null, "la liste — {$acteur}, bien {$nom}");
                $verdicts = array_merge_recursive($verdicts, $attendu);
            }
            $this->assertSame($acteur === 'bailleur' ? 1 : count($biens), $lus, "les biens lus par {$acteur}");
        }

        // Le décor éprouve chaque geste dans les deux sens : une aptitude toujours vraie ou fausse ne prouverait rien.
        foreach (GestesDuBien::GESTES as $geste) {
            $this->assertEqualsCanonicalizing([true, false], array_values(array_unique($verdicts[$geste])), $geste);
        }
    }

    /** ADR-0031 — l'agent sans `properties.update_any` : le bien d'un collègue se lit, se publie, ne se modifie pas. */
    public function test_l_agent_ne_modifie_pas_le_bien_d_un_collegue(): void
    {
        $this->assertSame(
            ['update' => false, 'duplicate' => false, 'change_status' => false, 'make_available' => false, 'archive' => false, 'publish' => true, 'unpublish' => false, 'delete' => false],
            $this->aptitudesDeLaFiche($this->agent, $this->bien($this->admin, PropertyStatus::Draft)),
        );
    }

    /** P257.04 — un bien loué ou vendu ne se publie pas : il repasse d'abord « Disponible ». */
    public function test_un_bien_loue_ou_vendu_ne_s_offre_pas_a_la_publication(): void
    {
        foreach ([PropertyStatus::Rented, PropertyStatus::Sold] as $statut) {
            $aptitudes = $this->aptitudesDeLaFiche($this->agent, $this->bien($this->agent, $statut));
            $this->assertFalse($aptitudes['publish'], $statut->value);
            $this->assertTrue($aptitudes['make_available'], $statut->value);
        }
    }

    /** L'API réarchiverait sans refus : l'aptitude dit qu'il n'y a plus rien à faire, et l'écran n'a pas à lire le statut. */
    public function test_un_bien_archive_ne_s_offre_pas_a_l_archivage(): void
    {
        $aptitudes = $this->aptitudesDeLaFiche($this->agent, $this->bien($this->agent, PropertyStatus::Archived));

        $this->assertFalse($aptitudes['archive']);
        $this->assertTrue($aptitudes['make_available']);
    }

    public function test_les_aptitudes_d_une_liste_se_demandent_et_leur_cout_ne_suit_pas_le_nombre_de_biens(): void
    {
        $requetes = function (int $attendus): int {
            $this->actingAsApi($this->admin);
            DB::flushQueryLog();
            DB::enableQueryLog();
            $lignes = $this->getJson('/api/properties?include=abilities&fields[properties]=id,title&per_page=50')->assertOk()->json('data');
            $n = count(DB::getQueryLog());
            DB::disableQueryLog();
            $this->assertCount($attendus, $lignes);
            $this->assertTrue($lignes[0]['abilities']['update']);

            return $n;
        };
        $lot = fn (int $n) => array_map(fn (int $i) => $this->bien($i % 2 ? $this->agent : $this->admin, PropertyStatus::Draft), range(1, $n));

        $lot(2);
        $requetes(2);
        $deux = $requetes(2);
        $lot(18);
        $this->assertSame($deux, $requetes(20));

        $ligne = $this->actingAsApi($this->admin)->getJson('/api/properties?fields[properties]=id,title')->assertOk()->json('data.0');
        $this->assertArrayNotHasKey('abilities', $ligne);
    }

    public function test_la_liste_publique_ne_porte_aucune_aptitude(): void
    {
        $bien = Property::factory()->published()->create(['agency_id' => $this->agence->id, 'user_id' => $this->admin->id]);

        $data = $this->actingAsApi($this->admin)->getJson('/api/public/properties?include=abilities')->assertOk()->json('data');
        $this->assertContains($bien->id, array_column($data, 'id'));
        $this->assertArrayNotHasKey('abilities', $data[0]);
        $this->assertArrayNotHasKey('abilities', $this->getJson("/api/public/properties/{$bien->slug}")->assertOk()->json('data'));
    }
}
