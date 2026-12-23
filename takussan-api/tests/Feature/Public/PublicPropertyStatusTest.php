<?php

namespace Tests\Feature\Public;

use App\Models\Address;
use App\Models\Enums\ContractType;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyVisibility;
use App\Models\Property;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * TCK-598 (V10, contrainte 10) — `GET /api/public/properties/{slug}/status`.
 *
 * Deux moitiés, et la seconde est la plus coûteuse à rater : l'état d'un bien loué, vendu ou retiré
 * sort ; l'EXISTENCE d'un bien qui n'a jamais été une annonce publique ne sort pas — six cas, un
 * corps identique octet pour octet à celui d'un slug inconnu.
 */
class PublicPropertyStatusTest extends TestCase
{
    use RefreshDatabase;

    private function bien(array $attributs = [], string $ville = 'Dakar', ?string $quartier = 'Mermoz'): Property
    {
        $property = Property::factory()->published()->create($attributs + [
            'contract_type' => ContractType::Rent,
        ]);
        Address::factory()->create([
            'addressable_id' => $property->id,
            'addressable_type' => Property::class,
            'city' => $ville,
            'neighborhood' => $quartier,
        ]);

        return $property;
    }

    /** AC10 — publié puis loué : `state=rented`, la ville, le quartier, et des similaires publics. */
    public function test_un_bien_publie_puis_loue_rend_son_etat_et_des_similaires(): void
    {
        $loue = $this->bien();
        $voisin = $this->bien();
        $loue->update(['status' => PropertyStatus::Rented]);

        $this->getJson("/api/public/properties/{$loue->slug}")->assertNotFound();

        $reponse = $this->getJson("/api/public/properties/{$loue->slug}/status")
            ->assertOk()
            ->assertJsonPath('data.state', 'rented')
            ->assertJsonPath('data.contract_type', 'rent')
            ->assertJsonPath('data.location.city', 'Dakar')
            ->assertJsonPath('data.location.quarter', 'Mermoz');

        $this->assertSame([$voisin->id], array_column($reponse->json('data.similar'), 'id'));
        $this->assertStringNotContainsString('collaborators', $reponse->getContent());
    }

    /** Vendu → `sold` ; archivé, en maintenance, indisponible → `withdrawn` ; servi → `available`. */
    public function test_chaque_statut_retire_a_son_code(): void
    {
        foreach ([
            PropertyStatus::Sold->value => 'sold',
            PropertyStatus::Archived->value => 'withdrawn',
            PropertyStatus::UnderMaintenance->value => 'withdrawn',
            PropertyStatus::Unavailable->value => 'withdrawn',
            PropertyStatus::Available->value => 'available',
        ] as $statut => $etat) {
            $bien = $this->bien(['status' => $statut]);
            $this->getJson("/api/public/properties/{$bien->slug}/status")
                ->assertOk()
                ->assertJsonPath('data.state', $etat);
        }
    }

    /**
     * AC10 — six cas, et un 404 INDISCERNABLE d'un slug inconnu : même code, même corps. Chaque bien
     * est d'abord loué (un statut que l'état admet) : c'est l'AUTRE critère qui doit le refuser.
     */
    public function test_un_bien_qui_n_a_jamais_ete_une_annonce_publique_rend_le_404_d_un_slug_inconnu(): void
    {
        $inconnu = $this->getJson('/api/public/properties/slug-qui-n-existe-pas/status')->assertNotFound();

        $supprime = $this->bien(['status' => PropertyStatus::Rented]);
        $supprime->delete();

        $cas = [
            'brouillon' => $this->bien(['status' => PropertyStatus::Draft]),
            'en attente de modération' => $this->bien(['status' => PropertyStatus::PendingReview]),
            'refusé' => $this->bien(['status' => PropertyStatus::Rejected]),
            'privé' => $this->bien(['status' => PropertyStatus::Rented, 'visibility' => PropertyVisibility::Private]),
            'de test' => $this->bien(['status' => PropertyStatus::Rented, 'is_test' => true]),
            'jamais publié' => $this->bien(['status' => PropertyStatus::Rented, 'published_at' => null]),
            'supprimé' => $supprime,
        ];

        foreach ($cas as $nom => $bien) {
            $reponse = $this->getJson("/api/public/properties/{$bien->slug}/status");
            $this->assertSame(404, $reponse->status(), "« {$nom} » ne rend pas 404.");
            $this->assertSame($inconnu->getContent(), $reponse->getContent(), "Le 404 de « {$nom} » se distingue d'un slug inconnu.");
        }
    }

    /** Un similaire retiré APRÈS la mise en cache des similaires ne ressort pas. */
    public function test_un_similaire_devenu_non_public_ne_ressort_pas(): void
    {
        $loue = $this->bien(['status' => PropertyStatus::Rented]);
        $voisin = $this->bien();

        $this->getJson("/api/public/properties/{$loue->slug}/status")->assertOk()->assertJsonCount(1, 'data.similar');

        Property::query()->whereKey($voisin->id)->toBase()->update(['visibility' => PropertyVisibility::Private->value]);

        $this->getJson("/api/public/properties/{$loue->slug}/status")->assertOk()->assertJsonCount(0, 'data.similar');
    }

    /**
     * TCK-3022 (ADR-0141 § 4, AC1) — la sortie du public est DATÉE, et `gone` dit si elle remonte à
     * plus de 30 jours : 29 jours → non (le front sert la page en 200 `noindex`), 31 → oui (410).
     */
    public function test_la_sortie_du_public_est_datee_et_le_bien_part_apres_trente_jours(): void
    {
        $this->travelTo('2026-10-01 10:00:00');
        $loue = $this->bien();
        $loue->update(['status' => PropertyStatus::Rented]);
        $this->assertSame('2026-10-01 10:00:00', $loue->fresh()->left_public_at?->format('Y-m-d H:i:s'));

        $this->travelTo('2026-10-30 10:00:00');
        $this->getJson("/api/public/properties/{$loue->slug}/status")
            ->assertOk()
            ->assertJsonPath('data.state', 'rented')
            ->assertJsonPath('data.left_public_at', '2026-10-01T10:00:00+00:00')
            ->assertJsonPath('data.gone', false);

        $this->travelTo('2026-11-01 10:00:00');
        $this->getJson("/api/public/properties/{$loue->slug}/status")
            ->assertOk()
            ->assertJsonPath('data.state', 'rented')
            ->assertJsonPath('data.gone', true);
    }

    /** Loué puis vendu : le bien était déjà sorti, la date ne bouge pas. */
    public function test_un_second_statut_retire_ne_redate_pas_la_sortie(): void
    {
        $this->travelTo('2026-10-01 10:00:00');
        $bien = $this->bien();
        $bien->update(['status' => PropertyStatus::Rented]);

        $this->travelTo('2026-10-20 10:00:00');
        $bien->update(['status' => PropertyStatus::Sold]);

        $this->assertSame('2026-10-01 10:00:00', $bien->fresh()->left_public_at?->format('Y-m-d H:i:s'));
    }

    /**
     * AC2 — redevenu public, le bien perd sa date : sa fiche est servie et `/status` ne dit jamais
     * `gone`, même avec une date ancienne restée sur la ligne (une agence réactivée n'écrit pas le bien).
     */
    public function test_un_bien_redevenu_public_n_est_jamais_parti(): void
    {
        $this->travelTo('2026-08-01 10:00:00');
        $bien = $this->bien();
        $bien->update(['status' => PropertyStatus::Rented]);

        $this->travelTo('2026-11-01 10:00:00');
        $bien->update(['status' => PropertyStatus::Available]);
        $this->assertNull($bien->fresh()->left_public_at);

        Property::query()->whereKey($bien->id)->toBase()->update(['left_public_at' => '2026-08-01 10:00:00']);

        $this->getJson("/api/public/properties/{$bien->slug}")->assertOk();
        $this->getJson("/api/public/properties/{$bien->slug}/status")
            ->assertOk()
            ->assertJsonPath('data.state', 'available')
            ->assertJsonPath('data.gone', false);
    }

    /** Sans date de sortie (bien loué dès sa création), jamais `gone` : le doute sert la page. */
    public function test_un_bien_retire_sans_date_de_sortie_n_est_pas_parti(): void
    {
        $bien = $this->bien(['status' => PropertyStatus::Rented]);
        $this->assertNull($bien->fresh()->left_public_at);

        $this->travel(400)->days();
        $this->getJson("/api/public/properties/{$bien->slug}/status")
            ->assertOk()
            ->assertJsonPath('data.left_public_at', null)
            ->assertJsonPath('data.gone', false);
    }

    /** Une copie d'un bien loué (`replicate()`) n'hérite pas de sa date de sortie. */
    public function test_une_copie_n_herite_pas_de_la_date_de_sortie(): void
    {
        $loue = $this->bien();
        $loue->update(['status' => PropertyStatus::Rented]);
        $this->assertNotNull($loue->fresh()->left_public_at);

        $copie = $loue->fresh()->replicate(['slug', 'reference_number']);
        $copie->save();

        $this->assertNull($copie->fresh()->left_public_at);
    }

    /** `?similar=0` — la question du proxy du front : l'état sans le calcul des similaires. */
    public function test_l_etat_se_lit_sans_similaires_sur_demande(): void
    {
        $loue = $this->bien(['status' => PropertyStatus::Rented]);
        $this->bien();

        $this->getJson("/api/public/properties/{$loue->slug}/status?similar=0")
            ->assertOk()
            ->assertJsonPath('data.state', 'rented')
            ->assertJsonCount(0, 'data.similar');
    }
}
