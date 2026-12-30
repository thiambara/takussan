<?php

namespace App\Support\Blade;

use App\Models\Enums\Currency;
use App\Providers\AppServiceProvider;
use App\Services\Formatting\CurrencyFormatter;

/**
 * TCK-084 — runtime helper backing the `@currency($amount, $currency)` Blade
 * directive registered in {@see AppServiceProvider::boot()}.
 *
 * Lives outside the service provider so PHPStan/Pint don't fight the closure
 * generator and so the rendered PHP stays small.
 */
final class CurrencyDirective
{
    /**
     * Resolve the Currency enum instance from a flexible input then defer to
     * {@see CurrencyFormatter}. `null` and unknown codes silently fall back
     * to XOF — the goal is to keep PDFs from blowing up for a stray legacy
     * row that pre-dates TCK-084.
     */
    public static function render(int|float|null $amount, mixed $currency = null, ?string $locale = null): string
    {
        if ($amount === null) {
            return '';
        }

        $resolved = self::resolve($currency);

        return app(CurrencyFormatter::class)->format($amount, $resolved, $locale);
    }

    /**
     * P268.01 — un montant et ses autres devises (`other_currencies`), à la suite : « 200 000 F CFA +
     * 1 000,00 € ». Un montant nul se tait, sauf à n'avoir que lui.
     *
     * @param  array<string, mixed>  $cell
     */
    public static function renderAll(array $cell, string $key, mixed $currency = null): string
    {
        $amounts = [['currency' => $currency, $key => $cell[$key] ?? 0], ...($cell['other_currencies'] ?? [])];
        $useful = array_filter($amounts, fn (array $of): bool => (float) ($of[$key] ?? 0) !== 0.0);

        return implode(' + ', array_map(
            fn (array $of): string => self::render((float) $of[$key], $of['currency']),
            $useful === [] ? [$amounts[0]] : $useful,
        ));
    }

    private static function resolve(mixed $currency): Currency
    {
        if ($currency instanceof Currency) {
            return $currency;
        }

        if (is_string($currency) && $currency !== '') {
            $tried = Currency::tryFrom(strtoupper($currency));
            if ($tried !== null) {
                return $tried;
            }
        }

        return Currency::default();
    }
}
