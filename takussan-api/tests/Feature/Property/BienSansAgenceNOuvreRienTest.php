<?php

namespace Tests\Feature\Property;

use App\Models\Agency;
use App\Models\Property;
use App\Models\User;
use App\Services\Property\PrimaryPropertyContact;
use App\Services\Property\PropertyListScope;
use App\Services\Property\ResponsibleAgentAssigner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Support\FabriqueDemandesEtVisites;
use Tests\TestCase;

/**
 * TCK-4043 (P341.09 ; ADR-0157, point 5) — un bien a toujours une agence : aucune règle du bien n'ouvre plus rien à une
 * agence nulle. La base refuse ce bien, mais un bien relu SANS sa colonne `agency_id` y ressemblait, et rendait ses droits
 * à l'auteur qui a quitté l'agence.
 */
class BienSansAgenceNOuvreRienTest extends TestCase
{
    use FabriqueDemandesEtVisites;
    use RefreshDatabase;

    private Agency $agence;

    private User $parti;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();
        $this->agence = $this->agence();
        // L'auteur n'a plus aucun profil dans l'agence du bien.
        $this->parti = User::factory()->create();
        $this->bien = $this->bienDe($this->agence, $this->parti);
    }

    private function sansSaColonne(): Property
    {
        return Property::query()->select(['id', 'user_id', 'status', 'visibility', 'published_at', 'held_by_agency'])->findOrFail($this->bien->id);
    }

    #[TestWith(['update'])]
    #[TestWith(['delete'])]
    #[TestWith(['publish'])]
    #[TestWith(['duplicate'])]
    public function test_aucun_geste_ne_revient_a_l_auteur_parti(string $geste): void
    {
        $this->assertFalse($this->parti->can($geste, $this->bien), 'bien entier');
        $this->assertFalse($this->parti->can($geste, $this->sansSaColonne()), 'bien relu sans son agence');
    }

    public function test_l_auteur_parti_n_en_est_ni_le_proprietaire_ni_le_contact(): void
    {
        $bien = $this->sansSaColonne();

        $this->assertFalse(PrimaryPropertyContact::estProprietaire($this->parti, $bien));
        $this->assertFalse(PrimaryPropertyContact::eligible($this->parti, $bien));
        $this->assertNull(PrimaryPropertyContact::createurDestinataire($bien));
        $this->assertNull(PrimaryPropertyContact::for($bien));
    }

    public function test_un_bien_dont_l_agence_est_inconnue_n_est_pas_public(): void
    {
        $this->assertTrue($this->bien->fresh()->agencyIsPublic());
        $this->assertFalse($this->sansSaColonne()->agencyIsPublic());
    }

    /** La cible se juge dans l'agence du bien, jamais dans celle de l'acteur à défaut. */
    public function test_l_agence_de_l_acteur_ne_remplace_pas_celle_du_bien(): void
    {
        $agent = $this->personnel($this->agence);

        $this->assertTrue(app(ResponsibleAgentAssigner::class)->cibleAdmise($this->bien, $agent));
        $this->assertFalse(app(ResponsibleAgentAssigner::class)->cibleAdmise($this->sansSaColonne(), $agent));
    }

    public function test_ni_la_liste_ni_le_filtre_public_ne_cherchent_un_bien_sans_agence(): void
    {
        $request = Request::create('/api/properties');
        $request->setUserResolver(fn () => $this->parti);

        foreach (['liste' => PropertyListScope::of($request), 'public' => Property::query()->ofPublicAgency()] as $nom => $requete) {
            $this->assertStringNotContainsString('"agency_id" is null', $requete->toSql(), $nom);
        }
    }
}
