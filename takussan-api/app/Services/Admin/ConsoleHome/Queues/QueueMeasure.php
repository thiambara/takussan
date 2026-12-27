<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Http\Resources\Bases\BaseResource;
use Carbon\Carbon;

/**
 * TCK-3038 — la mesure d'une file : compte, plus ancien, échéance, montant, urgence, et sa ventilation (`detail`,
 * des nombres que le front met en phrase : « 14 biens · 2 009 avis »).
 */
final readonly class QueueMeasure
{
    public const DEADLINE = 'deadline';

    public const HIGH = 'high';

    public const NORMAL = 'normal';

    public const LOW = 'low';

    /** L'ordre de « À traiter » : la plus urgente d'abord. */
    public const RANK = [self::DEADLINE => 0, self::HIGH => 1, self::NORMAL => 2, self::LOW => 3];

    /** La devise d'`amount` ; les autres suivent dans `other_currencies`, sans somme ni conversion (P328.04). */
    private const CURRENCY = 'XOF';

    /**
     * @param  array<string, int|string|null>  $detail
     * @param  list<array{currency: string, amount: string}>  $otherCurrencies
     */
    public function __construct(
        public int $count,
        public string $urgency,
        public ?string $oldestAt = null,
        public ?string $dueAt = null,
        public ?string $amount = null,
        public array $detail = [],
        public array $otherCurrencies = [],
    ) {}

    /** Un instant lu en base (colonne ou agrégat brut), sur le fil (ADR-0018). */
    public static function instant(mixed $value): ?string
    {
        return $value === null || $value === '' ? null : BaseResource::instantOnWire(Carbon::parse($value));
    }

    /** Un montant décimal en chaîne (principe 3). */
    public static function amount(mixed $value): ?string
    {
        return $value === null ? null : number_format((float) $value, 2, '.', '');
    }

    /**
     * Les montants d'une file à plusieurs devises, à étaler (`...`) dans le constructeur : les francs, puis les autres
     * par code croissant.
     *
     * @param  array<string, int|float|string>  $byCurrency  devise → montant
     * @return array{amount: ?string, otherCurrencies: list<array{currency: string, amount: string}>}
     */
    public static function amounts(array $byCurrency): array
    {
        $francs = $byCurrency === [] ? null : self::amount($byCurrency[self::CURRENCY] ?? 0);
        unset($byCurrency[self::CURRENCY]);
        ksort($byCurrency);

        $others = [];
        foreach ($byCurrency as $currency => $amount) {
            $others[] = ['currency' => $currency, 'amount' => self::amount($amount)];
        }

        return ['amount' => $francs, 'otherCurrencies' => $others];
    }
}
