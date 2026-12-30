<?php

namespace App\Services\Lease;

use App\Models\Lease;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * ADR-0152 § 5 (P324.02, TCK-3758) — les mois que la prolongation a signalés sans loyer ({@see ProlongationDeLEcheancier},
 * `leases.unbilled_months`), et leur émission par l'agence, mois par mois. L'avis demandait de les saisir ; aucune route ne le
 * permettait. Un mois couvert par un loyer, même annulé ou supprimé, ne se réémet pas.
 */
class LoyersManquants
{
    public function __construct(private readonly AvisDEcheancierTardif $avis) {}

    /** @return list<string> des mois `Y-m`, du plus ancien au plus récent */
    public static function mois(Lease $bail): array
    {
        $signales = collect(self::signales($bail))->unique();
        if ($signales->isEmpty()) {
            return [];
        }
        $couverts = array_map(fn (string $jour): string => substr($jour, 0, 7), ProlongationDeLEcheancier::moisCouverts($bail));
        $regleJusquA = RepriseDuBail::dernierMoisRegle($bail)?->format('Y-m');

        return $signales->diff($couverts)
            ->reject(fn (string $mois): bool => $regleJusquA !== null && $mois <= $regleJusquA)
            ->sort()->values()->all();
    }

    /** @return list<string> une lecture partielle du bail (`fields[leases]`) n'a pas la colonne : elle se relit */
    private static function signales(Lease $bail): array
    {
        return (array_key_exists('unbilled_months', $bail->getAttributes())
            ? $bail->unbilled_months
            : Lease::query()->whereKey($bail->getKey())->first(['id', 'unbilled_months'])?->unbilled_months) ?? [];
    }

    /**
     * Un loyer par mois choisi, au loyer en vigueur ce mois-là, dû le jour où il est demandé : la pénalité et les relances ne
     * comptent pas depuis une date où personne ne le réclamait. Jugé sur la ligne verrouillée : deux envois n'en écrivent qu'un.
     *
     * @param  list<string>  $mois
     * @return int le nombre d'échéances écrites, charges comprises
     */
    public function emettre(Lease $bail, array $mois): int
    {
        $ecrites = DB::transaction(function () use ($bail, $mois): int {
            $bail = Lease::query()->whereKey($bail->getKey())->lockForUpdate()->firstOrFail();
            abort_code_if(array_diff($mois, self::mois($bail)) !== [], 422, 'lease.month_not_missing');
            sort($mois);
            $ecrites = 0;
            foreach ($mois as $m) {
                $debut = CarbonImmutable::parse($m.'-01');
                $loyer = RepriseDuBail::loyerDAlors($bail, $debut) ?? ProlongationDeLEcheancier::loyerEnVigueurLe($bail, $debut);
                $ecrites += 1 + EcheanceDuMois::ecrire($bail, CarbonImmutable::today(), $debut, 1, $loyer);
            }

            return $ecrites;
        });
        $this->avis->envoyer($bail, $ecrites);

        return $ecrites;
    }
}
