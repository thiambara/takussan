<?php

namespace App\Services\Credits;

use App\Models\Agency;
use App\Models\CreditLot;
use App\Models\Enums\Capability;
use App\Models\User;
use App\Notifications\Credits\CreditsExpiringNotification;
use App\Services\Boost\BoostSettings;
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Payout\PayoutApprovers;
use App\Services\Property\PrimaryPropertyContact;
use Illuminate\Support\Collection;

/**
 * TCK-633 lot F (ADR-0061 §9) — un préavis par lot, réclamé atomiquement : deux ticks n'en envoient qu'un.
 *
 * TCK-3441 (P291.06) — il part à qui peut dépenser les crédits (`boost.spend`, la règle de
 * `CreditLotPolicy`), et aux administrateurs si personne de joignable ne la tient.
 */
final class CreditExpiryNotifier
{
    public function __construct(
        private readonly BoostSettings $settings,
        private readonly PayoutApprovers $members,
    ) {}

    public function sendNotices(): int
    {
        $days = $this->settings->expiryNoticeDays();
        if ($days <= 0) {
            return 0;
        }
        $count = 0;
        $lots = CreditLot::query()
            ->whereNull('expiry_notice_sent_at')
            ->where('remaining_amount', '>', 0)
            ->whereNotNull('expires_at')
            ->where('expires_at', '>', now())
            ->where('expires_at', '<=', now()->addDays($days))
            ->get();

        foreach ($lots as $lot) {
            $claimed = CreditLot::query()->whereKey($lot->getKey())->whereNull('expiry_notice_sent_at')
                ->update(['expiry_notice_sent_at' => now(), 'updated_at' => now()]);
            if ($claimed === 0) {
                continue;
            }
            $agency = Agency::withTrashed()->find($lot->agency_id);
            foreach ($this->recipients($agency, (int) $lot->agency_id) as $member) {
                $member->notify(new CreditsExpiringNotification($lot->remaining_amount, $lot->expires_at->toDateString(), (string) $agency?->name, (int) $lot->agency_id));
            }
            $count++;
        }

        return $count;
    }

    /** @return Collection<int, User> */
    private function recipients(?Agency $agency, int $agencyId): Collection
    {
        $spenders = $agency === null
            ? collect()
            : $this->members->holders($agency, Capability::BoostSpend)
                ->filter(static fn (User $user): bool => PrimaryPropertyContact::joignable($user))
                ->values();

        return $spenders->isNotEmpty() ? $spenders : AdminsDeLAgence::destinataires($agencyId);
    }
}
