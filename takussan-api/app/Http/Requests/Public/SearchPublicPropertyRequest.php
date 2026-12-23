<?php

namespace App\Http\Requests\Public;

use App\Http\Requests\BaseFormRequest;
use App\Http\Requests\Concerns\FiltreParPointEtRayon;
use App\Models\Enums\PropertyCondition;
use App\Models\Enums\PropertyType;
use App\Models\Enums\RentPeriod;
use App\Models\Enums\TitleType;
use App\Rules\InstantIso;
use App\Rules\JourIso;
use App\Services\Places\CompteursDuLieu;
use Closure;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;

/**
 * TCK-304/305 — extrait de PublicPropertyController::search(), ou les regles etaient inline.
 */
class SearchPublicPropertyRequest extends BaseFormRequest
{
    /**
     * `lat`, `lng`, `radius_km` et `RADIUS_KM_MAX` — le meme contrat que
     * `MapPublicPropertyRequest`, defini une seule fois (ADR-0023, TCK-346).
     */
    use FiltreParPointEtRayon;

    /** P185.02 (TCK-2061) — les bornes de `criteria.cities` dans `SavedSearchCriteria`. */
    public const VILLES_MAX = 20;

    public const VILLE_LONGUEUR_MAX = 120;

    /**
     * TCK-2607 — les bornes de `locations` : au plus 12 quartiers de 100 caractères (la borne de
     * `location`). L'alerte en exige au moins 2 (`SavedSearchCriteria`) ; l'URL en accepte 1 : la
     * puce d'un quartier se retire seule, et la liste qui reste ne doit pas rendre 422.
     */
    public const QUARTIERS_MAX = 12;

    public const QUARTIER_LONGUEUR_MAX = 100;

    /** TCK-2517 — les comptes par option que `facets` peut demander, plafonnés à ces quatre. */
    public const FACETTES = ['contract_type', 'type', 'bedrooms', 'neighborhood'];

    /**
     * L'autorisation reste dans le controleur / la policy (principes 1 et 2, TCK-306).
     * `BaseFormRequest` refuse par defaut : sans cette surcharge, l'endpoint rendrait 403.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * TCK-335 — le front serialise ses booleens avec `String(v)` et envoie donc la
     * CHAINE « true ». La regle `boolean` de Laravel n'accepte que
     * true/false/1/0/"1"/"0" : `?furnished=true` rendait 422 — sur le filtre le plus
     * courant d'un marche locatif, et dans les DEUX sens. On normalise ici plutot que
     * d'elargir la regle, pour que `?furnished=nimportequoi` continue de rendre 422
     * au lieu d'etre lu comme `false`.
     */
    protected function prepareForValidation(): void
    {
        parent::prepareForValidation();

        foreach (['furnished', 'featured', 'placements'] as $cle) {
            $valeur = $this->input($cle);

            if (! is_string($valeur)) {
                continue;
            }

            $normalise = filter_var($valeur, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);

            if ($normalise !== null) {
                $this->merge([$cle => $normalise]);
            }
        }

        $this->villesEnListe();
        $this->enListe('locations');
        $this->ecreteDisponibiliteAuPresent();
    }

    /**
     * P185.02 (TCK-2061) — `cities` arrive en liste à virgules depuis l'URL du front
     * (`cities=Dakar,Thiès`, la forme de `type` et `condition`), ou en tableau (`cities[]=Dakar`).
     * La chaîne devient un tableau, segments vides retirés ; un tableau passe tel quel, sa règle
     * le juge.
     */
    private function villesEnListe(): void
    {
        $this->enListe('cities');
    }

    /**
     * Une liste à virgules (`cities=Dakar,Thiès`, `locations=Mermoz,Ngor`) devient un tableau,
     * segments vides retirés ; un tableau passe tel quel, sa règle le juge. TCK-2607 : la forme
     * de `cities`, reprise pour `locations`.
     */
    private function enListe(string $cle): void
    {
        $valeur = $this->input($cle);

        if (! is_string($valeur)) {
            return;
        }

        $this->merge([$cle => array_values(array_filter(
            array_map('trim', explode(',', $valeur)),
            fn (string $segment) => $segment !== '',
        ))]);
    }

    /**
     * TCK-335 — une date de disponibilite ANTERIEURE au jour meme est ramenee a
     * aujourd'hui.
     *
     * Le defaut d'origine etait `after_or_equal:today`, qui faisait rendre 422 a
     * toute recherche sauvegardee le jour ou sa date passait. Le retirer seul aurait
     * ete PIRE, et c'est mesure : `available_from=2020-01-01` rend alors 200 avec
     * **8 biens sur 258** — les seuls dont `available_from` est nul, la clause du
     * service OR-joignant `IS NULL` a `<= <horodatage>`. On passait d'une erreur
     * bruyante a un mensonge discret, qu'aucune assertion « rend 200 » ne distingue.
     *
     * Ecreter restitue l'intention : une recherche ecrite hier pour « disponible des
     * maintenant » veut toujours dire « disponible des maintenant ».
     */
    private function ecreteDisponibiliteAuPresent(): void
    {
        $valeur = $this->input('available_from');

        if (! is_string($valeur)) {
            return;
        }

        try {
            $date = Carbon::parse($valeur);
        } catch (\Throwable) {
            // Chaine indatable : on ne touche a rien, la regle `date` rend le 422.
            return;
        }

        if ($date->isBefore(today())) {
            $this->merge(['available_from' => today()->toDateString()]);
        }
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'q' => 'nullable|string|max:200',
            'search' => 'nullable|string|max:200',
            'location' => 'nullable|string|max:100',
            'city' => 'nullable|string|max:100',
            // P185.02 (TCK-2061) — la liste de villes du profil (TCK-136), en OU comme l'alerte la
            // lit (TCK-599). Mêmes bornes que `SavedSearchCriteria` (20 villes de 120 caractères) :
            // toute alerte enregistrée s'ouvre en résultats. Une seule clé de règle, pour que la
            // carte et `search-filters.parity.test.ts` la voient comme les autres.
            'cities' => [
                'nullable', 'array', 'max:'.self::VILLES_MAX,
                function (string $attribut, mixed $valeur, Closure $echec): void {
                    foreach ((array) $valeur as $ville) {
                        if (! is_string($ville) || mb_strlen($ville) > self::VILLE_LONGUEUR_MAX) {
                            $echec(__('validation.in', ['attribute' => $attribut]));

                            return;
                        }
                    }
                },
            ],
            // TCK-2607 — plusieurs quartiers, en OU, chacun résolu comme `location` (référentiel
            // puis clé repliée du texte libre) : « Voir les N biens » de l'orientation et le lien
            // d'une alerte à `criteria.locations`.
            'locations' => [
                'nullable', 'array', 'max:'.self::QUARTIERS_MAX,
                function (string $attribut, mixed $valeur, Closure $echec): void {
                    foreach ((array) $valeur as $quartier) {
                        if (! is_string($quartier) || mb_strlen($quartier) > self::QUARTIER_LONGUEUR_MAX) {
                            $echec(__('validation.in', ['attribute' => $attribut]));

                            return;
                        }
                    }
                },
            ],
            // TCK-635 (ADR-0062 §8) — la région d'une ville homonyme ; le front ne l'écrit que là.
            'region' => 'nullable|string|max:100',
            'price_min' => 'nullable|numeric|min:0',
            'price_max' => 'nullable|numeric|min:0',
            'bedrooms' => 'nullable|integer|min:0|max:50',
            'bathrooms' => 'nullable|integer|min:0|max:50',
            // TCK-335 — surface et « en vedette » etaient exposes par le panneau de
            // filtres et par le pied de page, et absents d'ici : `validated()` les
            // jetait en silence, l'interface affichait la puce, et le compte restait
            // celui du catalogue entier.
            'area_min' => 'nullable|numeric|min:0',
            'area_max' => 'nullable|numeric|min:0',
            'featured' => 'nullable|boolean',
            // TCK-1853 (P187.06) — une LISTE (`type=villa,house`) jugée valeur par valeur contre
            // `PropertyType`, comme `condition` (TCK-508) : une valeur inconnue rend 422 au lieu
            // d'écarter le catalogue en silence. Un segment vide (`villa,`) reste ignoré, comme le
            // fait `PropertySearchService`.
            'type' => [
                'nullable', 'string', 'max:500',
                function (string $attribut, mixed $valeur, Closure $echec): void {
                    foreach (explode(',', (string) $valeur) as $type) {
                        if (trim($type) !== '' && PropertyType::tryFrom(trim($type)) === null) {
                            $echec(__('validation.in', ['attribute' => $attribut]));

                            return;
                        }
                    }
                },
            ],
            'contract_type' => 'nullable|in:sale,rent',
            // TCK-3028 (suite) — les annonces d'une page de lieu `/places/{ville}[/{quartier}][/{contrat}]`, filtrées
            // EXACTEMENT comme son compteur (`CompteursDuLieu`) : le lieu par son slug PUBLIC (référentiel, jamais le
            // texte de l'adresse), le contrat par son segment — `rent` (mensuel, annuel ou sans période), `short-stay`
            // (journalier OU hebdomadaire), `sale`. `rent_period` ne prend qu'une valeur et ne dit pas « sans période ».
            'place_city' => ['nullable', 'required_with:place_neighborhood', 'string', 'regex:/^[a-z0-9-]{1,200}$/'],
            'place_neighborhood' => ['nullable', 'string', 'regex:/^[a-z0-9-]{1,200}$/'],
            'place_contract' => ['nullable', Rule::in(array_keys(CompteursDuLieu::contrats()))],
            // TCK-1853 (P187.06) — une enum, comme `title_type` (TCK-491).
            'rent_period' => ['nullable', Rule::enum(RentPeriod::class)],
            'furnished' => 'nullable|boolean',
            'tags' => 'nullable|string',
            // ── GEO, contrat « viewport » (ADR-0023, chemin 1) ────────────────
            // Le rectangle existe depuis TCK-280 et n'est atteint par PERSONNE :
            // `SEARCH_FILTER_KEYS` (takussan-web/src/types/search.ts) ne porte
            // aucune cle geo. Il est CONSERVE et son statut est desormais ecrit :
            // il sert a synchroniser la liste de resultats avec le cadrage de la
            // carte. Il se conjoint (ET) au rayon si les deux sont envoyes.
            'lat_min' => 'nullable|numeric|between:-90,90',
            'lat_max' => 'nullable|numeric|between:-90,90',
            'lng_min' => 'nullable|numeric|between:-180,180',
            'lng_max' => 'nullable|numeric|between:-180,180',

            // ── GEO, contrat « point + rayon » (TCK-346, ADR-0023) ────────────
            // Les trois regles viennent du trait : `/map` les porte a l'identique.
            ...$this->reglesPointEtRayon(),

            // `distance` exige le point, pour la meme raison : sans lui, le tri
            // n'a pas d'origine. Le refuser en 422 vaut mieux que de retomber en
            // silence sur le tri par defaut — le front croirait trier.
            'sort' => [
                'nullable', 'in:relevance,price_asc,price_desc,created_desc,distance',
                function (string $attribut, mixed $valeur, Closure $echec): void {
                    if ($valeur === 'distance' && ! $this->porteUnPointGeo()) {
                        $echec(__('validation.sort_distance_requires_point'));
                    }
                },
            ],
            'floor_number' => 'nullable|integer|min:0|max:200',
            // TCK-491 — une enum, jamais une chaine libre : un statut inconnu doit rendre 422
            // plutot que d'ecarter le catalogue entier en silence, comme `contract_type`.
            'title_type' => ['nullable', Rule::enum(TitleType::class)],
            // TCK-508 — une LISTE (`condition=new,off_plan`), validee valeur par valeur : une
            // valeur inconnue glissee derriere une valeur valide rend 422, au lieu d'etre
            // transmise a Meilisearch qui rendrait 0 bien sans rien dire.
            'condition' => [
                'nullable', 'string', 'max:100',
                function (string $attribut, mixed $valeur, Closure $echec): void {
                    foreach (explode(',', (string) $valeur) as $etat) {
                        if (PropertyCondition::tryFrom(trim($etat)) === null) {
                            $echec(__('validation.in', ['attribute' => $attribut]));

                            return;
                        }
                    }
                },
            ],
            // TCK-335 — `after_or_equal:today` faisait POURRIR toute recherche sauvegardee
            // et tout lien partage : le jour ou la date passait, l'URL rendait 422, et le
            // front affichait « 0 bien trouve ». La borne n'a de sens qu'a la SAISIE, pas a
            // la relecture d'une URL ecrite hier. `date` reste, elle garde le 422 sur
            // `available_from=not-a-date` (PublicPropertySearchFiltersTest).
            // TCK-2768 — et `JourIso` refuse ce que `date` relisait de travers (« 12/11/2026 » → le 11 décembre) :
            // le front écarte d'abord une valeur d'URL que l'API refuserait, une recherche partagée ne pourrit pas.
            'available_from' => ['nullable', 'date', new JourIso],
            // TCK-2496 — les biens publiés APRÈS cet instant (ISO 8601) : le front compte ainsi les biens nouveaux d'une
            // recherche récente (`per_page=1`, `meta.total`). Jamais dans le futur : rien n'y est publié, et un 0
            // silencieux y passerait pour une réponse.
            // TCK-2768 — un instant (le front envoie `toISOString()`) : `InstantIso`, qui admet aussi un jour seul.
            'published_after' => ['nullable', 'date', new InstantIso, 'before_or_equal:now'],
            // TCK-2517 — les biens d'une agence, d'un agent : le slug de leur fiche publique (`ProfilDuFiltre`). Un slug
            // inconnu ou hors ligne rend une liste vide, jamais une erreur. Sous l'un d'eux, la liste suit le prédicat du
            // portefeuille des fiches (public ET disponible).
            'agency' => 'nullable|string|max:120',
            'agent' => 'nullable|string|max:120',
            // TCK-2517 — les comptes par option (`meta.facets`), liste à virgules parmi `FACETTES`.
            'facets' => [
                'nullable', 'string', 'max:100',
                function (string $attribut, mixed $valeur, Closure $echec): void {
                    foreach (explode(',', (string) $valeur) as $facette) {
                        if (! in_array(trim($facette), self::FACETTES, true)) {
                            $echec(__('validation.in', ['attribute' => $attribut]));

                            return;
                        }
                    }
                },
            ],
            'page' => 'nullable|integer|min:1',
            'per_page' => 'nullable|integer|min:1|max:100',
            // TCK-687 (P18.01) — `false` coupe les emplacements ET les places réservées : ni
            // `sponsored`, ni `placement: reserved`, ni impression comptée. Pour un appelant qui
            // n'affiche pas les emplacements (la rangée « À vendre » de l'accueil). Absent : `true`.
            'placements' => 'nullable|boolean',
            // TCK-1008 (P55.01) — l'heure de graine de la page 1 (`seed_hour` de sa réponse), que le
            // front renvoie avec les pages suivantes. Jamais de 422 : une heure illisible, trop
            // ancienne ou future est ignorée par `PropertySearchService`, qui prend l'heure courante.
            'seed_hour' => 'nullable|string|max:20',
        ];
    }
}
