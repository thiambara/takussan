<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Models\Enums\KycDossierStatus;
use App\Models\Enums\PlatformAbility;
use App\Models\KycDossier;
use App\Models\User;
use Carbon\CarbonInterface;

/** TCK-3038 — les dossiers KYC déposés (`submitted`, le filtre par défaut de la page) ; `high` au-delà de 48 h. */
final class KycQueue implements ConsoleQueue
{
    public const HIGH_AFTER_HOURS = 48;

    public function key(): string
    {
        return 'kyc';
    }

    public function ability(): ?PlatformAbility
    {
        return PlatformAbility::KycView;
    }

    public function measure(User $user, CarbonInterface $now): QueueMeasure
    {
        $row = KycDossier::query()->where('status', KycDossierStatus::Submitted->value)
            ->toBase()->selectRaw('COUNT(*) AS n, MIN(submitted_at) AS oldest_at')->first();
        $oldest = QueueMeasure::instant($row->oldest_at);

        return new QueueMeasure(
            count: (int) $row->n,
            urgency: $oldest !== null && $now->copy()->subHours(self::HIGH_AFTER_HOURS)->greaterThan($oldest) ? QueueMeasure::HIGH : QueueMeasure::NORMAL,
            oldestAt: $oldest,
        );
    }
}
