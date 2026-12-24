<?php

namespace Tests\Feature\Search;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\PropertyType;
use App\Models\Profiles\AgentProfile;
use App\Models\Property;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\InteractsWithMeilisearch;

/**
 * TCK-3551 (P301.05) — une recherche hors UTF-8 ne trouve rien, et ne rend jamais 500 : la règle que
 * `BookingSearch` et `LeaseSearch` portaient déjà. Le client Meilisearch ne sait pas l'encoder en JSON, et
 * l'exception naissait avant le moteur.
 */
class RechercheHorsUtf8Test extends ApiTestCase
{
    use InteractsWithMeilisearch;
    use RefreshDatabase;

    private const SAISIE = '%FF%FE';

    /** @return array<string, array{string}> */
    public static function lecturesEnListe(): array
    {
        $chemins = [
            'agencies', 'conversations/contacts', 'customers', 'documents', 'me/document-vault',
            'maintenance-requests', 'users', 'bookings', 'leases',
        ];
        $cas = ['search/messages' => ['/api/search/messages?q='], 'search/documents' => ['/api/search/documents?q=']];
        foreach ($chemins as $chemin) {
            $cas[$chemin] = ["/api/{$chemin}?filter[search]="];
        }

        return $cas;
    }

    #[DataProvider('lecturesEnListe')]
    public function test_la_liste_est_vide_et_jamais_500(string $url): void
    {
        $this->entrer();

        $this->getJson($url.self::SAISIE)
            ->assertOk()
            ->assertJsonCount(0, 'data')
            ->assertJsonPath('meta.total', 0);
    }

    public function test_la_page_vide_garde_la_taille_demandee(): void
    {
        $this->entrer();

        foreach (['messages', 'documents'] as $objet) {
            $this->getJson("/api/search/{$objet}?q=".self::SAISIE.'&per_page=5&page=2')
                ->assertOk()
                ->assertJsonPath('meta.per_page', 5)
                ->assertJsonPath('meta.current_page', 2)
                ->assertJsonPath('meta.last_page', 1);
        }
    }

    /** Les comptes suivent la liste : la fiche existe, et la recherche illisible n'en compte aucune. */
    public function test_les_comptes_de_clients_et_de_maintenance_ne_comptent_rien(): void
    {
        $this->entrer();

        $total = fn (string $url): int => (int) collect($this->getJson($url)->assertOk()->json('data'))->flatten()->filter(fn ($v) => is_int($v))->sum();
        $this->assertGreaterThan(0, $total('/api/customers/pipeline-stats'), 'Témoin : sans recherche, la fiche est comptée.');
        $this->assertSame(0, $total('/api/customers/pipeline-stats?filter[search]='.self::SAISIE));
        $this->assertSame(0, $total('/api/maintenance-requests/summary?filter[search]='.self::SAISIE));
    }

    /** La suggestion est publique : tout est vide, y compris les recherches populaires. */
    public function test_la_suggestion_publique_ne_propose_rien(): void
    {
        // « appart » suivi d'un octet fautif : à une faute près, le type « Appartement » répondait encore.
        Property::factory()->published()->create(['type' => PropertyType::Apartment]);
        $fr = ['Accept-Language' => 'fr'];
        $this->getJson('/api/search/suggest?q=appart', $fr)->assertOk()->assertJsonCount(1, 'data.property_types');

        $this->getJson('/api/search/suggest?q=appart%FF', $fr)
            ->assertOk()
            ->assertExactJson(['data' => [
                'interpretation' => null,
                'completions' => [],
                'popular' => [],
                'places' => [],
                'previews' => [],
                'property_types' => [],
            ]]);
    }

    /** Un collègue (un contact joignable) et une fiche client : la liste sans recherche n'est pas vide. */
    private function entrer(): void
    {
        $agence = Agency::factory()->create();
        AgentProfile::factory()->create(['agency_id' => $agence->id]);
        Customer::factory()->create(['agency_id' => $agence->id]);
        $this->apiActingAsRole('agency_admin', ['agency' => $agence]);
    }
}
