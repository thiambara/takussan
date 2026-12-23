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
 * - `GET /api/public/market-index/history?place=…` : les séries du lieu, une par case — pour les tiers qui
 *   reprennent les données : aucun écran du site ne la lit, et c'est voulu (TCK-3228) ;
 * - `GET /api/public/market-index.csv` : toutes les cases publiées, licence CC BY 4.0 en tête.
 *
 * **Une case non publiée ne sort jamais d'ici**, ni son chiffre ni sa taille d'échantillon : l'indice
 * part de {@see MarketIndexSnapshot::scopeServie()} — la « dernière période » comprise — ; l'historique
 * et le CSV de {@see MarketIndexSnapshot::scopeConservee()}, qui garde en plus les cases publiées d'un
 * quartier depuis fusionné (TCK-3216). La version de méthode est rendue avec chaque case.
 */
class PublicMarketIndexController extends Controller
{
    public const LICENCE = 'CC BY 4.0';

    public const LICENCE_URL = 'https://creativecommons.org/licenses/by/4.0/';

    public const ATTRIBUTION = 'Indice Takussan';

    public function __construct(private readonly SlugPublicDeLieu $slugs) {}

    public function index(MarketIndexRequest $request): JsonResponse
    {
        // Un lieu inconnu rend 404, qu'il y ait des cases ou non.
        $requete = $this->filtrees($request, MarketIndexSnapshot::query()->servie());

        // La dernière période est celle de l'INDICE, prise avant les filtres : un lieu passé sous le
        // seuil ce mois-ci rend une liste vide, jamais le chiffre d'un mois plus ancien présenté comme courant.
        $periode = MarketIndexSnapshot::query()->servie()->max('period');
        // TCK-3032 — le premier mois servi borne la couverture du JSON-LD `Dataset` (`AAAA-MM/AAAA-MM`) : le CSV
        // porte toute la suite, un intervalle ouvert à gauche n'est pas une forme que schema.org documente. D'où la
        // portée du CSV ; sans période servie, rien n'est publié et il n'y a pas de couverture.
        $premiere = $periode !== null ? MarketIndexSnapshot::query()->conservee()->min('period') : null;
        // TCK-3224 — le dernier mois FIGÉ, publié ou non : son nom seul, pour que la page dise que le mois servi n'est pas
        // le dernier. Hors de `servie()` à dessein : ni case, ni compte, ni échantillon n'en sort.
        $dernierFige = MarketIndexSnapshot::query()->max('period');
        $cases = collect();
        $version = null;
        if ($periode !== null) {
            $version = MarketIndexSnapshot::query()->servie()->whereDate('period', $periode)->max('method_version');
            $cases = $requete->whereDate('period', $periode)->where('method_version', $version)
                ->orderBy('place_type')->orderBy('place_id')->orderBy('contract')->orderBy('type_group')
                ->orderByRaw('bedrooms NULLS FIRST')->orderBy('metric')
                ->get();
        }

        return $this->json([
            'data' => $this->formater($cases),
            'meta' => $this->meta($version) + [
                'period' => $periode !== null ? substr((string) $periode, 0, 7) : null,
                'first_period' => $premiere !== null ? substr((string) $premiere, 0, 7) : null,
                'latest_snapshot_period' => $dernierFige !== null ? substr((string) $dernierFige, 0, 7) : null,
            ],
        ]);
    }

    public function history(MarketIndexRequest $request): JsonResponse
    {
        $cases = $this->filtrees($request, MarketIndexSnapshot::query()->conservee(), avecFusionnes: true)
            ->orderBy('period')->orderBy('method_version')->get();
        $lignes = $this->formater($cases);

        $series = [];
        foreach ($lignes as $l) {
            // Le lieu entre dans la clé : un quartier fusionné garde SA série, jamais additionnée à celle de la cible.
            $cle = implode('|', [$l['place']['type'], $l['place']['id'], $l['contract'], $l['type_group'], $l['bedrooms'] ?? '-', $l['metric']]);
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
        // La série du lieu demandé d'abord, celles des quartiers qui y ont été fusionnés ensuite (tri stable).
        $demande = $this->lieuDemande($request)[1] ?? null;
        [$propres, $fusionnees] = collect($series)->partition(fn (array $s) => $s['place']['id'] === $demande);

        return $this->json(['data' => $propres->concat($fusionnees)->values()->all(), 'meta' => $this->meta($cases->max('method_version'))]);
    }

    public function csv(): Response
    {
        $cases = MarketIndexSnapshot::query()->conservee()
            ->orderBy('period')->orderBy('method_version')->orderBy('place_type')->orderBy('place_id')
            ->orderBy('contract')->orderBy('type_group')->orderByRaw('bedrooms NULLS FIRST')->orderBy('metric')
            ->get();

        $flux = fopen('php://temp', 'r+');
        fwrite($flux, '# '.self::ATTRIBUTION.' — prix demandés des annonces publiées sur Takussan (asking prices, not transaction prices)'."\n");
        fwrite($flux, '# Licence : '.self::LICENCE.' ('.self::LICENCE_URL.') — attribution : « '.self::ATTRIBUTION.' »'."\n");
        fwrite($flux, '# Seuil de publication : '.IndiceDesPrix::SEUIL.' annonces par case, et '.IndiceDesPrix::SEUIL_ANNONCEURS.' annonceurs distincts depuis la version 2 de la méthode ; devise : XOF'."\n");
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

    /**
     * @param  Builder<MarketIndexSnapshot>  $requete
     * @param  bool  $avecFusionnes  joindre au quartier demandé ceux qui y ont été fusionnés
     * @return Builder<MarketIndexSnapshot>
     */
    private function filtrees(MarketIndexRequest $request, Builder $requete, bool $avecFusionnes = false): Builder
    {
        if (($lieu = $this->lieuDemande($request)) !== null) {
            [$type, $id] = $lieu;
            $requete->where('place_type', $type)->where(fn (Builder $q) => $q
                ->where('place_id', $id)
                // Un quartier fusionné pointe toujours la cible finale : `fusionner()` ne laisse aucune chaîne.
                ->when($avecFusionnes && $type === PlaceText::TYPE_NEIGHBORHOOD, fn (Builder $f) => $f
                    ->orWhereIn('place_id', GeoNeighborhood::query()->where('merged_into_id', $id)->select('id'))));
        }
        if (($contrat = $request->contrat()) !== null) {
            $requete->where('contract', $contrat);
        }
        if (($groupe = $request->groupe()) !== null) {
            $requete->where('type_group', $groupe);
        }

        return $requete;
    }

    /** @return array{0: string, 1: int}|null */
    private function lieuDemande(MarketIndexRequest $request): ?array
    {
        $lieu = $request->lieu();

        return $lieu === null ? null : $this->resoudre($lieu[0], $lieu[1]);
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

    /**
     * @param  int|string|null  $version  celle des cases servies ; `null` (rien n'est servi) rend celle du code (TCK-3228)
     * @return array<string, mixed>
     */
    private function meta(int|string|null $version): array
    {
        return [
            'measure' => 'asking_prices',
            'method_version' => (int) ($version ?? IndiceDesPrix::METHOD_VERSION),
            'threshold' => IndiceDesPrix::SEUIL,
            'window_days' => IndiceDesPrix::FENETRE_JOURS,
            'license' => ['name' => self::LICENCE, 'url' => self::LICENCE_URL, 'attribution' => self::ATTRIBUTION],
        ];
    }
}
