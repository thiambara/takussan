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

    /** @param  array<string, int|string|null>  $detail */
    public function __construct(
        public int $count,
        public string $urgency,
        public ?string $oldestAt = null,
        public ?string $dueAt = null,
        public ?string $amount = null,
        public array $detail = [],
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
}
