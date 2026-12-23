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
     * P268.01 — un `other_currencies` déjà rendu, ramené à certains de ses montants (`$rename` : clé lue →
     * clé rendue) ; une devise dont ils sont tous nuls se tait.
     *
     * @param  array{other_currencies?: list<array<string, string|float>>}  $source
     * @param  array<int|string, string>  $keys
     * @return array{}|array{other_currencies: list<array<string, string|float>>}
     */
    public static function only(array $source, array $keys): array
    {
        $byCurrency = [];
        foreach ($source['other_currencies'] ?? [] as $other) {
            foreach ($keys as $read => $key) {
                $byCurrency[$other['currency']][$key] = (float) ($other[is_int($read) ? $key : $read] ?? 0);
            }
        }

        return self::others($byCurrency, '', array_values($keys));
    }

    /**
     * P268.01 — plusieurs `other_currencies` réunis en un, chaque devise une fois avec tous ses montants.
     *
     * @param  list<string>  $keys
     * @param  array{other_currencies?: list<array<string, string|float>>}  ...$sources
     * @return array{}|array{other_currencies: list<array<string, string|float>>}
     */
    public static function merge(array $keys, array ...$sources): array
    {
        $byCurrency = [];
        foreach ($sources as $source) {
            foreach ($source['other_currencies'] ?? [] as $other) {
                $byCurrency[$other['currency']] = array_merge($byCurrency[$other['currency']] ?? [], array_diff_key($other, ['currency' => true]));
            }
        }

        return self::others($byCurrency, '', $keys);
    }

    /**
     * P268.06 — des montants nommés lus chacun par devise (`clé → devise → montant`), rangés par devise ;
     * `$into` porte déjà cette forme (`devise → clé → montant`).
     *
     * @param  array<string, array<string, int|float>>  $amounts
     * @param  array<string, array<string, int|float>>  $into
     * @return array<string, array<string, int|float>>
     */
    public static function byKey(array $amounts, array $into = []): array
    {
        foreach ($amounts as $key => $byCurrency) {
            foreach ($byCurrency as $currency => $amount) {
                $into[$currency][$key] = $amount;
            }
        }

        return $into;
    }

    /**
     * P268.06 — plusieurs tables `devise → clé → montant` additionnées, chaque devise de son côté.
     *
     * @param  array<string, array<string, int|float>>  ...$tables
     * @return array<string, array<string, int|float>>
     */
    public static function sum(array ...$tables): array
    {
        $sum = [];
        foreach ($tables as $table) {
            foreach ($table as $currency => $amounts) {
                foreach ($amounts as $key => $amount) {
                    $sum[$currency][$key] = ($sum[$currency][$key] ?? 0.0) + $amount;
                }
            }
        }

        return $sum;
    }

    /**
     * P268.06 — des séries nommées (`nom → devise → étiquette → montant`), à étaler : `currency`, une liste par
     * nom dans cette devise, et `other_currencies` si une autre devise porte un montant non nul.
     *
     * @param  array<string, array<string, array<string, int|float>>>  $series
     * @param  list<string>  $labels
     * @return array<string, mixed>
     */
    public static function series(array $series, array $labels, string $currency): array
    {
        $points = fn (string $code): array => array_map(
            fn (array $byCurrency): array => array_map(fn (string $label): float => self::of($byCurrency, $code, $label), $labels),
            $series,
        );

        $others = [];
        foreach (array_keys(array_merge(...array_values($series))) as $code) {
            $lists = $points($code);
            if ($code !== $currency && array_filter(array_merge(...array_values($lists)), fn (float $amount): bool => $amount !== 0.0) !== []) {
                $others[$code] = ['currency' => $code, ...$lists];
            }
        }
        ksort($others);

        return ['currency' => $currency, ...$points($currency), ...($others === [] ? [] : ['other_currencies' => array_values($others)])];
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
