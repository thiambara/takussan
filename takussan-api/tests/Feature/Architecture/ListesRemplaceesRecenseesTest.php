<?php

namespace Tests\Feature\Architecture;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\Route as RouteFacade;
use ReflectionClass;
use ReflectionMethod;
use ReflectionNamedType;
use Tests\Feature\Api\Agency\AgencyRoleCapabilitiesTest;
use Tests\Feature\Api\InventoryPieceParPieceTest;
use Tests\Feature\Api\PropertyMediaTest;
use Tests\Feature\Api\PropertyTagsTest;
use Tests\Feature\Property\PropertyContactsTest;
use Tests\TestCase;

/**
 * TCK-3820 (P330.08, ADR-0153) — une liste s'écrit par différence : la remplacer depuis une lecture périmée efface ce
 * qu'un collègue vient d'y mettre. Toute route d'écriture sur un objet existant qui reçoit une liste est rangée ici, dans
 * UNE table : un test à deux lecteurs, une exception avec sa raison, ou la raison pour laquelle elle ne remplace rien.
 *
 * Une route neuve, ou une liste neuve sur une route rangée, rougit. Une ligne qui ne correspond plus à rien aussi.
 *
 * Ce que le recensement voit : les listes déclarées dans la `FormRequest` du contrôleur, ses parentes et ses traits, par
 * `'x.*'` ou par un `'array'` dont les clés ne sont pas décrites. Il ne juge pas la raison écrite : une personne le fait.
 */
class ListesRemplaceesRecenseesTest extends TestCase
{
    /** @var array<string, array{listes: list<string>, test: array{class-string, string}}> */
    private const A_DEUX_LECTEURS = [
        'POST api/properties/{property}/tags' => [
            'listes' => ['add_tag_ids', 'remove_tag_ids', 'tag_ids', 'tag_names'],
            'test' => [PropertyTagsTest::class, 'test_deux_ajouts_partis_de_la_meme_lecture_restent_tous_les_deux'],
        ],
        'PUT api/properties/{property}/media/reorder' => [
            'listes' => ['order'],
            'test' => [PropertyMediaTest::class, 'test_deplacer_une_photo_garde_la_couverture_choisie_entre_temps'],
        ],
        'PUT api/properties/{property}/contacts' => [
            'listes' => ['contacts', 'removed_contact_ids', 'touched_contacts'],
            'test' => [PropertyContactsTest::class, 'test_deux_contacts_changes_depuis_la_meme_lecture_restent_tous_les_deux'],
        ],
        'PUT api/agencies/{agency}/roles/{role}/capabilities' => [
            'listes' => ['add_capabilities', 'capabilities', 'remove_capabilities'],
            'test' => [AgencyRoleCapabilitiesTest::class, 'test_une_capacite_retiree_ne_revient_pas_par_l_ajout_d_une_autre'],
        ],
        'PUT|PATCH api/inventories/{inventory}' => [
            'listes' => ['removed_room_ids', 'rooms', 'touched_rooms'],
            'test' => [InventoryPieceParPieceTest::class, 'test_deux_pieces_touchees_depuis_la_meme_lecture_restent_toutes_les_deux'],
        ],
    ];

    /** @var array<string, array{listes: list<string>, raison: string}> la liste est bien remplacée, et voici pourquoi c'est admis */
    private const EXCEPTIONS = [
        // Une décision du porteur est attendue.
        'PUT|PATCH api/customers/{customer}' => ['listes' => ['seeking_cities', 'seeking_neighborhoods', 'seeking_property_types'], 'raison' => 'ce que cherche un client, donnée personnelle : attend sa décision (ADR-0153) ; formulaire relu, ne part que si elle a changé'],

        // Un dialogue relit à l'ouverture, et dit la version changée pendant la saisie (ADR-0153 § 4).
        'PATCH api/admin/alert-rules/{alertRule}' => ['listes' => ['channels', 'recipients.emails', 'recipients.webhooks'], 'raison' => 'TCK-3814 : le dialogue relit à l\'ouverture et n\'envoie que les champs changés'],
        'PUT|PATCH api/threshold-alerts/{threshold_alert}' => ['listes' => ['recipient_ids'], 'raison' => 'TCK-3814 : le dialogue relit à l\'ouverture et n\'envoie que les champs changés'],
        'PATCH api/admin/feature-flags/{key}' => ['listes' => ['segments.agency_ids', 'segments.roles'], 'raison' => 'P303.10 : le dialogue dit la nouvelle version ; rien de plus, décidé en P330.09'],
        'PUT api/admin/ai/roles/{role}' => ['listes' => ['chain'], 'raison' => 'P303.10 : le dialogue dit la nouvelle version ; rien de plus, décidé en P330.09 ; l\'ordre des maillons fait partie du choix'],

        // Un formulaire relu (P303.09) : seuls les champs changés partent, et la valeur changée ailleurs se dit.
        'PUT|PATCH api/agencies/{agency}' => ['listes' => ['highlights', 'showcase_property_ids'], 'raison' => 'fiche de l\'agence, formulaire relu : une liste courte, dite sous son champ si elle a changé'],
        'PATCH api/admin/radar/crawl/sources/{site}' => ['listes' => ['start_urls'], 'raison' => 'TCK-3822, formulaire relu : les adresses ne partent que si elles ont changé'],
        'PUT|PATCH api/settings/{setting}' => ['listes' => ['value'], 'raison' => 'un réglage est une seule valeur, même quand c\'est une liste ; paramètres de la plateforme, formulaire relu'],

        // Une seule personne écrit : la titulaire du compte.
        'PATCH api/me/agent-profiles/{agent_profile}/directory' => ['listes' => ['languages', 'neighborhood_ids'], 'raison' => 'son propre profil'],
        'PATCH api/me/agent-profiles/{agent_profile}/specialization' => ['listes' => ['intervention_zones'], 'raison' => 'son propre profil'],
        'PATCH api/me/profiles/{sp_profile}/availability' => ['listes' => ['available_slots'], 'raison' => 'son propre profil'],
        'PATCH api/me/profiles/{sp_profile}/trades' => ['listes' => ['intervention_zones', 'trades'], 'raison' => 'son propre profil'],
        'PATCH api/me' => ['listes' => ['navigation.personas'], 'raison' => 'sa propre préférence de navigation'],
        'PUT api/me/wizard-drafts/{key}' => ['listes' => ['data'], 'raison' => 'son propre brouillon, laissé tel quel par décision en P330.09'],
        'POST api/maintenance-requests/{maintenanceRequest}/quote/submit' => ['listes' => ['attachments', 'lines'], 'raison' => 'le devis d\'un seul prestataire ; un devis approuvé se refuse en 422, et les pièces jointes s\'ajoutent'],

        // Remplacées en bloc, jamais mesurées à deux lecteurs : l'angle 330 ne les a pas relevées.
        'PATCH api/admin/announcements/{announcement}' => ['listes' => ['segment.agency_ids', 'segment.audiences', 'segment.roles'], 'raison' => 'le public d\'une annonce de la plateforme se choisit d\'un bloc, par un opérateur de la console ; non mesuré à deux'],
        'PATCH api/admin/radar/listings/{listing}' => ['listes' => ['amenities'], 'raison' => 'correction d\'une annonce relevée, champ par champ : la liste ne part que si elle a changé ; non mesuré à deux'],
        'PATCH api/admin/radar/targets/{target}' => ['listes' => ['criteria'], 'raison' => 'les critères d\'une cible se jugent ensemble, et ne partent que s\'ils ont changé ; non mesuré à deux'],
        'PATCH api/admin/notification-templates/{event}/{channel}' => ['listes' => ['templates'], 'raison' => 'les textes d\'un avis, par langue, écrits par un opérateur de la console ; non mesuré à deux'],
        'PATCH api/admin/integrations/{integration}' => ['listes' => ['credentials', 'metadata'], 'raison' => 'les identifiants fusionnent clé par clé ; `metadata` est remplacé en bloc, non mesuré à deux'],
        'PUT|PATCH api/integrations/{integration}' => ['listes' => ['credentials', 'metadata'], 'raison' => 'les identifiants fusionnent clé par clé ; `metadata` est remplacé en bloc, non mesuré à deux'],
        'POST|PATCH api/property-visits/{visit}/report' => ['listes' => ['objections'], 'raison' => 'le compte rendu d\'une visite s\'écrit d\'un bloc, par qui l\'a menée ; non mesuré à deux'],
    ];

    /** @var array<string, array{listes: list<string>, raison: string}> la liste n'écrase rien d'enregistré */
    private const NE_REMPLACENT_PAS = [
        // Ajoutent.
        'POST api/admin/radar/listings/{listing}/photos' => ['listes' => ['photos'], 'raison' => 'ajoute des photos'],
        'POST api/admin/radar/listings/{listing}/source' => ['listes' => ['captures'], 'raison' => 'ajoute des captures'],
        'POST api/admin/radar/outreaches/{outreach}/reply' => ['listes' => ['captures'], 'raison' => 'dépose une réponse et ses captures'],
        'POST api/conversations/{conversation}/messages' => ['listes' => ['mentions'], 'raison' => 'crée un message'],
        'POST api/customers/{customer}/tags' => ['listes' => ['tags'], 'raison' => 'ajoute ; le retrait a sa propre route'],
        'POST api/inventories/{inventory}/room-photos' => ['listes' => ['photos'], 'raison' => 'ajoute des photos'],
        'POST api/leases/{lease}/deposit-refund' => ['listes' => ['attachments', 'uploads'], 'raison' => 'crée la restitution et ses pièces'],
        'PUT api/maintenance-requests/{maintenanceRequest}/complete' => ['listes' => ['photos'], 'raison' => 'ajoute les photos de fin'],
        'POST api/maintenance-requests/{maintenanceRequest}/contest-resolution' => ['listes' => ['photos'], 'raison' => 'ajoute des photos'],
        'POST api/maintenance-requests/{maintenanceRequest}/photos' => ['listes' => ['photos'], 'raison' => 'ajoute des photos'],
        'POST api/maintenance-requests/{maintenanceRequest}/reschedule-requests' => ['listes' => ['proposed_slots'], 'raison' => 'crée une demande de report'],
        'POST api/properties/{property}/media' => ['listes' => ['photos'], 'raison' => 'ajoute des photos'],
        'POST api/agencies/{agency}/service-providers/invite' => ['listes' => ['intervention_zones', 'trades'], 'raison' => 'crée une invitation'],

        // Désignent les objets d'un geste.
        'POST api/admin/radar/advertisers/{advertiser}/outreaches' => ['listes' => ['listing_ids'], 'raison' => 'les annonces du message envoyé'],
        'POST api/admin/radar/advertisers/{advertiser}/publish' => ['listes' => ['listing_ids'], 'raison' => 'les annonces à publier'],
        'POST api/admin/radar/advertisers/{advertiser}/publish-mandate' => ['listes' => ['listing_ids'], 'raison' => 'les annonces à publier'],
        'POST api/agencies/{agency}/bank-statement-lines/confirm-batch' => ['listes' => ['line_ids'], 'raison' => 'les lignes à confirmer'],
        'POST api/agencies/{agency}/members/{user}/handover' => ['listes' => ['successors'], 'raison' => 'qui reprend quoi'],
        'POST api/leases/{lease}/missing-rents' => ['listes' => ['months'], 'raison' => 'les mois à émettre'],
        'POST api/radar/claims/{token}/confirm' => ['listes' => ['listings'], 'raison' => 'les annonces confirmées par leur annonceur'],

        // Écrivent ligne par ligne, ou rien.
        'PUT|PATCH api/me/notification-preferences' => ['listes' => ['preferences'], 'raison' => 'une ligne par avis et par canal : la case non envoyée reste'],
        'POST api/admin/notification-templates/{event}/{channel}/preview' => ['listes' => ['sample_data'], 'raison' => 'un aperçu, rien n\'est enregistré'],
    ];

    public function test_chaque_route_qui_recoit_une_liste_est_rangee(): void
    {
        $trouvees = $this->routesQuiRecoiventUneListe();
        $rangees = array_map(
            static fn (array $ligne): array => $ligne['listes'],
            self::A_DEUX_LECTEURS + self::EXCEPTIONS + self::NE_REMPLACENT_PAS,
        );
        ksort($rangees);

        $this->assertSame(
            count(self::A_DEUX_LECTEURS) + count(self::EXCEPTIONS) + count(self::NE_REMPLACENT_PAS),
            count($rangees),
            'Une route est rangée dans deux tables.',
        );
        $this->assertSame($rangees, $trouvees, 'Une route qui reçoit une liste n\'est pas rangée, ou une ligne ne vaut plus. '
            .'Une liste s\'écrit par ajouts et retraits (ADR-0153) : ranger la route avec son test à deux lecteurs, '
            .'ou, si elle remplace la liste, dans `EXCEPTIONS` avec sa raison.');
    }

    public function test_chaque_test_a_deux_lecteurs_existe(): void
    {
        foreach (self::A_DEUX_LECTEURS as $route => ['test' => [$classe, $methode]]) {
            $this->assertTrue(method_exists($classe, $methode), "{$route} : {$classe}::{$methode} n'existe pas.");
        }
    }

    public function test_chaque_ligne_sans_test_porte_une_raison(): void
    {
        foreach (self::EXCEPTIONS + self::NE_REMPLACENT_PAS as $route => ['raison' => $raison]) {
            $this->assertNotSame('', trim($raison), "{$route} n'a pas de raison.");
        }
    }

    /** @return array<string, list<string>> « MÉTHODES uri » → ses listes, triées */
    private function routesQuiRecoiventUneListe(): array
    {
        $parAction = [];
        foreach (RouteFacade::getRoutes() as $route) {
            $methodes = array_values(array_intersect(['POST', 'PUT', 'PATCH'], $route->methods()));
            // Un POST sans objet dans son adresse crée : il n'a rien à écraser.
            if ($methodes === [] || ($methodes === ['POST'] && ! str_contains($route->uri(), '{'))) {
                continue;
            }
            $listes = $this->listesDe($route);
            if ($listes !== []) {
                // `PUT` et `PATCH` d'une même adresse, ou `POST` et `PATCH` d'un même geste : une seule ligne.
                $cle = $route->uri().' '.$route->getActionName();
                $parAction[$cle]['uri'] = $route->uri();
                $parAction[$cle]['methodes'] = array_unique([...($parAction[$cle]['methodes'] ?? []), ...$methodes]);
                $parAction[$cle]['listes'] = $listes;
            }
        }

        $trouvees = [];
        foreach ($parAction as ['uri' => $uri, 'methodes' => $methodes, 'listes' => $listes]) {
            $trouvees[implode('|', array_intersect(['POST', 'PUT', 'PATCH'], $methodes)).' '.$uri] = $listes;
        }
        ksort($trouvees);

        return $trouvees;
    }

    /** @return list<string> */
    private function listesDe(Route $route): array
    {
        [$controleur, $methode] = explode('@', $route->getActionName()) + [1 => '__invoke'];
        if (! str_starts_with($controleur, 'App\\') || ! method_exists($controleur, $methode)) {
            return [];
        }

        $listes = [];
        foreach ((new ReflectionMethod($controleur, $methode))->getParameters() as $parametre) {
            $type = $parametre->getType();
            if ($type instanceof ReflectionNamedType && is_subclass_of($type->getName(), FormRequest::class)) {
                $listes = [...$listes, ...$this->listesDeclarees($this->sourceDe(new ReflectionClass($type->getName())))];
            }
        }
        $listes = array_values(array_unique($listes));
        sort($listes);

        return $listes;
    }

    /** @return list<string> */
    private function listesDeclarees(string $source): array
    {
        preg_match_all("/'([\w.]+)\.\*(?:\.[\w.*]+)?'\s*=>/", $source, $elements);
        preg_match_all("/'([\w.]+)'\s*=>\s*\[[^\]]*'array'/", $source, $tableaux);
        $opaques = array_filter(
            $tableaux[1],
            static fn (string $cle): bool => preg_match("/'".preg_quote($cle, '/')."\./", $source) !== 1,
        );

        return array_values(array_unique([...$elements[1], ...$opaques]));
    }

    /** La source de la requête, de ses parentes et de leurs traits, celles du dépôt seulement. */
    private function sourceDe(ReflectionClass $classe): string
    {
        $source = '';
        for ($c = $classe; $c !== false && str_starts_with($c->getName(), 'App\\'); $c = $c->getParentClass()) {
            $source .= file_get_contents((string) $c->getFileName());
            foreach ($c->getTraits() as $trait) {
                $source .= str_starts_with($trait->getName(), 'App\\') ? file_get_contents((string) $trait->getFileName()) : '';
            }
        }

        return $source;
    }
}
