<?php

namespace App\Services\Payments;

/**
 * TCK-3192 (P258.03) — la forme d'un montant qui porte plusieurs devises : celle de l'agence garde les
 * clés d'avant, chaque autre suit dans `other_currencies`, sans somme commune ni conversion.
 *
 * `other_currencies` (par code croissant) n'est là que si une autre devise porte un montant non nul.
 */
final class AmountsByCurrency
{
    /**
     * @param  array<string, array<string, int|float>>  $byCurrency  devise → montants nommés
     */
    public static function of(array $byCurrency, string $currency, string $key = 'amount'): float
    {
        return round((float) ($byCurrency[$currency][$key] ?? 0), 2);
    }

    /**
     * À étaler (`...`) à la suite des clés de la devise de l'agence.
     *
     * @param  array<string, array<string, int|float>>  $byCurrency
     * @param  list<string>  $keys
     * @return array{}|array{other_currencies: list<array<string, string|float>>}
     */
    public static function others(array $byCurrency, string $currency, array $keys = ['amount']): array
    {
        unset($byCurrency[$currency]);
        ksort($byCurrency);

        $others = [];
        foreach (array_keys($byCurrency) as $other) {
            $amounts = [];
            foreach ($keys as $key) {
                $amounts[$key] = self::of($byCurrency, $other, $key);
            }
            if (array_filter($amounts, fn (float $amount): bool => $amount !== 0.0) !== []) {
                $others[] = ['currency' => $other, ...$amounts];
            }
        }

        return $others === [] ? [] : ['other_currencies' => $others];
    }

    /**
     * Les lignes SQL d'une requête groupée par devise (`currency`), indexées par elle.
     *
     * @param  iterable<object>  $rows
     * @param  array<string, string>  $columns  clé rendue → colonne lue
     * @return array<string, array<string, float>>
     */
    public static function fromRows(iterable $rows, array $columns): array
    {
        $byCurrency = [];
        foreach ($rows as $row) {
            foreach ($columns as $key => $column) {
                $byCurrency[$row->currency][$key] = ($byCurrency[$row->currency][$key] ?? 0.0) + (float) $row->{$column};
            }
        }

        return $byCurrency;
    }
}
