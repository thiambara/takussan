<?php

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Public\MarketIndexRequest;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\MarketIndexSnapshot;
use App\Models\PlaceText;
use App\Services\Market\IndiceDesPrix;
use App\Services\Places\SlugPublicDeLieu;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Illuminate\Support\Collection;

/**
 * TCK-3031 (ADR-0141 § 3) — l'indice Takussan des prix demandés, en lecture publique.
 *
 * - `GET /api/public/market-index` : les cases de la DERNIÈRE période publiée, filtrables par lieu
 *   (`place=dakar` ou `dakar/mermoz`), contrat et type regroupé ;
 * - `GET /api/public/market-index/history?place=…` : les séries du lieu, une par case ;
 * - `GET /api/public/market-index.csv` : toutes les cases publiées, licence CC BY 4.0 en tête.
 *
 * **Une case non publiée ne sort jamais d'ici**, ni son chiffre ni sa taille d'échantillon : les
 * trois lectures partent de {@see MarketIndexSnapshot::scopeServie()}, et seulement d'elle — la
 * « dernière période » comprise. La version de méthode est rendue avec chaque case.
 */
class PublicMarketIndexController extends Controller
{
    public const LICENCE = 'CC BY 4.0';

    public const LICENCE_URL = 'https://creativecommons.org/licenses/by/4.0/';

    public const ATTRIBUTION = 'Indice Takussan';

    public function __construct(private readonly SlugPublicDeLieu $slugs) {}

    public function index(MarketIndexRequest $request): JsonResponse
    {
        $requete = $this->filtrees($request); // un lieu inconnu rend 404, qu'il y ait des cases ou non

        // La dernière période est celle de l'INDICE, prise avant les filtres : un lieu passé sous le
        // seuil ce mois-ci rend une liste vide, jamais le chiffre d'un mois plus ancien présenté comme courant.
        $periode = MarketIndexSnapshot::query()->servie()->max('period');
        // TCK-3032 — le premier mois servi borne la couverture du JSON-LD `Dataset` (`AAAA-MM/AAAA-MM`) : le CSV
        // porte toute la suite, un intervalle ouvert à gauche n'est pas une forme que schema.org documente.
        $premiere = MarketIndexSnapshot::query()->servie()->min('period');
        $cases = collect();
        if ($periode !== null) {
            $version = MarketIndexSnapshot::query()->servie()->whereDate('period', $periode)->max('method_version');
            $cases = $requete->whereDate('period', $periode)->where('method_version', $version)
                ->orderBy('place_type')->orderBy('place_id')->orderBy('contract')->orderBy('type_group')
                ->orderByRaw('bedrooms NULLS FIRST')->orderBy('metric')
                ->get();
        }

        return $this->json([
            'data' => $this->formater($cases),
            'meta' => $this->meta() + [
                'period' => $periode !== null ? substr((string) $periode, 0, 7) : null,
                'first_period' => $premiere !== null ? substr((string) $premiere, 0, 7) : null,
            ],
        ]);
    }

    public function history(MarketIndexRequest $request): JsonResponse
    {
        $cases = $this->filtrees($request)->orderBy('period')->orderBy('method_version')->get();
        $lignes = $this->formater($cases);

        $series = [];
        foreach ($lignes as $l) {
            $cle = implode('|', [$l['contract'], $l['type_group'], $l['bedrooms'] ?? '-', $l['metric']]);
            $series[$cle] ??= [
                'place' => $l['place'],
                'contract' => $l['contract'],
                'type_group' => $l['type_group'],
                'bedrooms' => $l['bedrooms'],
                'metric' => $l['metric'],
                'currency' => $l['currency'],
                'points' => [],
            ];
            $series[$cle]['points'][] = array_intersect_key($l, array_flip(['period', 'method_version', 'median', 'q1', 'q3', 'sample_size']));
        }
        ksort($series);

        return $this->json(['data' => array_values($series), 'meta' => $this->meta()]);
    }

    public function csv(): Response
    {
        $cases = MarketIndexSnapshot::query()->servie()
            ->orderBy('period')->orderBy('method_version')->orderBy('place_type')->orderBy('place_id')
            ->orderBy('contract')->orderBy('type_group')->orderByRaw('bedrooms NULLS FIRST')->orderBy('metric')
            ->get();

        $flux = fopen('php://temp', 'r+');
        fwrite($flux, '# '.self::ATTRIBUTION.' — prix demandés des annonces publiées sur Takussan (asking prices, not transaction prices)'."\n");
        fwrite($flux, '# Licence : '.self::LICENCE.' ('.self::LICENCE_URL.') — attribution : « '.self::ATTRIBUTION.' »'."\n");
        fwrite($flux, '# Seuil de publication : '.IndiceDesPrix::SEUIL.' annonces par case ; devise : XOF'."\n");
        fputcsv($flux, ['period', 'method_version', 'place_type', 'city_slug', 'neighborhood_slug', 'place_name', 'contract', 'type_group', 'bedrooms', 'metric', 'currency', 'median', 'q1', 'q3', 'sample_size'], ',', '"', '');
        foreach ($this->formater($cases) as $l) {
            fputcsv($flux, [
                $l['period'], $l['method_version'], $l['place']['type'],
                $l['place']['type'] === 'city' ? $l['place']['slug'] : $l['place']['city']['slug'],
                $l['place']['type'] === 'city' ? '' : $l['place']['slug'],
                $l['place']['name'], $l['contract'], $l['type_group'], $l['bedrooms'] ?? '', $l['metric'],
                $l['currency'], $l['median'], $l['q1'], $l['q3'], $l['sample_size'],
            ], ',', '"', '');
        }
        rewind($flux);
        $corps = (string) stream_get_contents($flux);
        fclose($flux);

        return response($corps, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="indice-takussan.csv"',
        ]);
    }

    /** @return Builder<MarketIndexSnapshot> */
    private function filtrees(MarketIndexRequest $request): Builder
    {
        $requete = MarketIndexSnapshot::query()->servie();

        if (($lieu = $request->lieu()) !== null) {
            [$type, $id] = $this->resoudre($lieu[0], $lieu[1]);
            $requete->where('place_type', $type)->where('place_id', $id);
        }
        if (($contrat = $request->contrat()) !== null) {
            $requete->where('contract', $contrat);
        }
        if (($groupe = $request->groupe()) !== null) {
            $requete->where('type_group', $groupe);
        }

        return $requete;
    }

    /** @return array{0: string, 1: int} */
    private function resoudre(string $ville, ?string $quartier): array
    {
        $v = $this->slugs->ville($ville);
        abort_if($v === null, 404);
        if ($quartier === null) {
            return [PlaceText::TYPE_CITY, (int) $v->getKey()];
        }

        $q = $this->slugs->quartier($v, $quartier);
        abort_if($q === null, 404);
        [$etat, $servi] = $this->slugs->etatDuQuartier($q);
        abort_if($etat === 'absent' || $servi === null, 404);

        return [PlaceText::TYPE_NEIGHBORHOOD, (int) $servi->getKey()];
    }

    /**
     * @param  Collection<int, MarketIndexSnapshot>  $cases
     * @return list<array<string, mixed>>
     */
    private function formater(Collection $cases): array
    {
        $villes = GeoCity::query()
            ->whereIn('id', $cases->where('place_type', PlaceText::TYPE_CITY)->pluck('place_id')->unique())
            ->get()->keyBy('id');
        $quartiers = GeoNeighborhood::query()->with('city')
            ->whereIn('id', $cases->where('place_type', PlaceText::TYPE_NEIGHBORHOOD)->pluck('place_id')->unique())
            ->get()->keyBy('id');

        $lignes = [];
        foreach ($cases as $c) {
            if ($c->place_type === PlaceText::TYPE_CITY) {
                $v = $villes->get($c->place_id);
                if ($v === null) {
                    continue;
                }
                $place = ['type' => 'city', 'id' => $v->id, 'name' => $v->name, 'slug' => $this->slugs->deLaVille($v), 'city' => null];
            } else {
                $q = $quartiers->get($c->place_id);
                if ($q === null || $q->city === null) {
                    continue;
                }
                $place = [
                    'type' => 'neighborhood', 'id' => $q->id, 'name' => $q->name, 'slug' => $this->slugs->duQuartier($q),
                    'city' => ['name' => $q->city->name, 'slug' => $this->slugs->deLaVille($q->city)],
                ];
            }

            $lignes[] = [
                'period' => $c->period->format('Y-m'),
                'method_version' => $c->method_version,
                'place' => $place,
                'contract' => $c->contract,
                'type_group' => $c->type_group,
                'bedrooms' => $c->bedrooms,
                'metric' => $c->metric,
                'currency' => 'XOF',
                'median' => (float) $c->median,
                'q1' => (float) $c->q1,
                'q3' => (float) $c->q3,
                'sample_size' => $c->sample_size,
            ];
        }

        return $lignes;
    }

    /** @return array<string, mixed> */
    private function meta(): array
    {
        return [
            'measure' => 'asking_prices',
            'method_version' => IndiceDesPrix::METHOD_VERSION,
            'threshold' => IndiceDesPrix::SEUIL,
            'window_days' => IndiceDesPrix::FENETRE_JOURS,
            'license' => ['name' => self::LICENCE, 'url' => self::LICENCE_URL, 'attribution' => self::ATTRIBUTION],
        ];
    }
}
