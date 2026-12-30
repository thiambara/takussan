<?php

namespace App\Services\Places;

use App\Models\Address;
use App\Models\Enums\ReferentialStatus;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * TCK-3026 (ADR-0141 § 1) — le slug PUBLIC d'un lieu, segment des chemins `/places/{ville}/{quartier}`,
 * et sa résolution inverse.
 *
 * - **Ville** : le slug du référentiel, suffixé du slug de sa région quand il n'est pas unique au pays
 *   (`velingara-kolda`). Le référentiel ne garantit l'unicité que par région
 *   (`geo_cities_region_slug_unique`) ; mesuré le 2026-11-28 en base de dev : 504 villes, 3 slugs
 *   partagés (dinguiraye, missirah, velingara).
 * - **Quartier** : son slug, unique dans sa ville (`geo_neighborhoods_city_slug_unique`), suffixé de
 *   `-quartier` s'il vaut un segment de contrat (`rent`, `sale`, `short-stay`) — le segment de contrat
 *   l'emporte.
 * - **Résolution d'un quartier** : n'importe quel statut est trouvé ; c'est {@see self::etatDuQuartier()}
 *   qui dit si la page existe (approuvé), redirige (fusionné → `canonique()`), ou n'existe pas.
 */
final class SlugPublicDeLieu
{
    /** Les segments de contrat de l'ADR-0141 § 2, qui priment sur un slug de quartier. */
    public const SEGMENTS_DE_CONTRAT = ['rent', 'sale', 'short-stay'];

    public const SUFFIXE_QUARTIER = '-quartier';

    /** Le référentiel des villes ne change qu'au rechargement du jeu de données. */
    private const TTL = 600;

    private const CACHE_KEY = 'places:city-slugs';

    private const CACHE_KEY_NOMS = 'places:shared-city-names';

    /** @var array<int, string>|null slug public par identifiant de ville */
    private ?array $parVille = null;

    /** @var list<string>|null les noms repliés que portent plusieurs villes */
    private ?array $nomsPartages = null;

    public function deLaVille(GeoCity $ville): string
    {
        return $this->table()[(int) $ville->getKey()] ?? $ville->slug;
    }

    public function duQuartier(GeoNeighborhood $quartier): string
    {
        return in_array($quartier->slug, self::SEGMENTS_DE_CONTRAT, true)
            ? $quartier->slug.self::SUFFIXE_QUARTIER
            : $quartier->slug;
    }

    /**
     * TCK-3028 (suite) — les slugs publics de la page de lieu d'une adresse, par ses identifiants du RÉFÉRENTIEL
     * (jamais son texte) : `null` pour une adresse sans ville rattachée ; `neighborhood` vaut le slug du quartier
     * approuvé, celui de sa cible s'il est fusionné dans un quartier approuvé de la même ville, `null` sinon (quartier
     * en attente, refusé, libre).
     *
     * @return array{city: string, neighborhood: string|null}|null
     */
    public function deLAdresse(?Address $adresse): ?array
    {
        $idVille = $adresse?->geo_city_id;
        $ville = $idVille === null ? null : ($this->table()[(int) $idVille] ?? null);
        if ($ville === null) {
            return null;
        }

        $quartier = null;
        if ($adresse->geo_neighborhood_id !== null) {
            $trouve = GeoNeighborhood::query()->find($adresse->geo_neighborhood_id);
            [$etat, $cible] = $trouve === null ? ['absent', null] : $this->etatDuQuartier($trouve);
            if ($etat !== 'absent' && $cible !== null && (int) $cible->geo_city_id === (int) $idVille) {
                $quartier = $this->duQuartier($cible);
            }
        }

        return ['city' => $ville, 'neighborhood' => $quartier];
    }

    /** Le chemin SANS langue de la page d'un lieu (`/places/{ville}[/{quartier}]`, ADR-0141 § 1). */
    public function chemin(GeoCity|GeoNeighborhood $lieu): string
    {
        return $lieu instanceof GeoCity
            ? '/places/'.$this->deLaVille($lieu)
            : '/places/'.$this->deLaVille($lieu->city).'/'.$this->duQuartier($lieu);
    }

    public function ville(string $slugPublic): ?GeoCity
    {
        $id = array_search($slugPublic, $this->table(), true);

        return $id === false ? null : GeoCity::query()->with('region')->find($id);
    }

    /** Le quartier de cette ville qui porte ce slug public, quel que soit son statut. */
    public function quartier(GeoCity $ville, string $slugPublic): ?GeoNeighborhood
    {
        $candidats = [];
        if (! in_array($slugPublic, self::SEGMENTS_DE_CONTRAT, true)) {
            $candidats[] = $slugPublic;
        }
        if (str_ends_with($slugPublic, self::SUFFIXE_QUARTIER)) {
            $base = substr($slugPublic, 0, -strlen(self::SUFFIXE_QUARTIER));
            if (in_array($base, self::SEGMENTS_DE_CONTRAT, true)) {
                $candidats = [$base];
            }
        }
        if ($candidats === []) {
            return null;
        }

        return GeoNeighborhood::query()
            ->where('geo_city_id', $ville->getKey())
            ->whereIn('slug', $candidats)
            ->first();
    }

    /**
     * Ce que devient une page de quartier : `['page', $q]` (approuvé, non fusionné),
     * `['canonical', $cible]` (fusionné dans un quartier approuvé), ou `['absent', null]`.
     *
     * @return array{0: 'page'|'canonical'|'absent', 1: GeoNeighborhood|null}
     */
    public function etatDuQuartier(GeoNeighborhood $quartier): array
    {
        if ($quartier->merged_into_id === null) {
            return $quartier->status === ReferentialStatus::Approved ? ['page', $quartier] : ['absent', null];
        }

        // `canonique()` ne refuse qu'une cible REFUSÉE ; une fusion peut viser un quartier en attente.
        $cible = $quartier->canonique();

        return $cible !== null && $cible->status === ReferentialStatus::Approved
            ? ['canonical', $cible]
            : ['absent', null];
    }

    /**
     * TCK-3130 (P256.05) — plusieurs villes du référentiel portent-elles ce nom (casse, accents et ponctuation
     * repliés) ? Aucune n'a alors de page sous le slug nu : la page à désigner ne se déduit pas du nom.
     */
    public function nomPartage(string $nom): bool
    {
        $this->nomsPartages ??= Cache::remember(self::CACHE_KEY_NOMS, self::TTL, fn (): array => DB::table('geo_cities')
            ->pluck('name')
            ->countBy(fn (string $n) => self::cleDuNom($n))
            ->filter(fn (int $villes) => $villes > 1)
            ->keys()
            ->all());

        return in_array(self::cleDuNom($nom), $this->nomsPartages, true);
    }

    private static function cleDuNom(string $nom): string
    {
        return Str::slug($nom);
    }

    /** @return array<int, string> */
    private function table(): array
    {
        return $this->parVille ??= Cache::remember(self::CACHE_KEY, self::TTL, function (): array {
            $lignes = DB::table('geo_cities')
                ->join('geo_regions', 'geo_regions.id', '=', 'geo_cities.geo_region_id')
                ->orderBy('geo_cities.id')
                ->get(['geo_cities.id', 'geo_cities.slug', 'geo_regions.slug as region_slug']);

            $occurrences = $lignes->countBy('slug');

            return $lignes->mapWithKeys(fn ($l) => [
                (int) $l->id => $occurrences[$l->slug] > 1 ? $l->slug.'-'.$l->region_slug : $l->slug,
            ])->all();
        });
    }
}
