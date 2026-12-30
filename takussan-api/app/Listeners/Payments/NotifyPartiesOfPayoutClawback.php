<?php

namespace App\Listeners\Payments;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Events\Payments\PayoutClawbackRecorded;
use App\Models\Agency;
use App\Models\BookingPayment;
use App\Models\Enums\Capability;
use App\Models\Invoice;
use App\Models\LeasePayment;
use App\Models\Property;
use App\Models\User;
use App\Services\Model\NotificationService;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Payout\PayoutApprovers;
use App\Services\Payout\PayoutClawbacks;
use Illuminate\Support\Facades\DB;

/**
 * P346.05 (TCK-4014 ; ADR-0039, amendement du 2026-10-24, point 2.8) — l'agence apprend ce qu'elle a à reprendre, le
 * bailleur ce que son prochain reversement perdra : le net de la reprise, jamais la somme rendue au payeur.
 */
class NotifyPartiesOfPayoutClawback
{
    public function __construct(
        private readonly NotificationService $notifications,
        private readonly PayoutApprovers $members,
    ) {}

    public function handle(PayoutClawbackRecorded $event): void
    {
        $clawback = DB::table(PayoutClawbacks::TABLE)->find($event->clawbackId);
        $agency = $clawback === null ? null : Agency::query()->find($clawback->agency_id);
        if ($clawback === null || $agency === null) {
            return;
        }

        $landlord = User::query()->find($clawback->landlord_id);
        $params = [
            'amount' => NotificationRenderer::money($clawback->amount, $clawback->currency),
            'property' => $this->property($clawback)?->title,
        ];
        $target = NotificationTarget::of('payouts')->forAgency($agency->id);

        // Un bailleur qui est aussi du personnel ne reçoit que le sien.
        foreach ($this->members->holders($agency, Capability::PayoutsCreate)->where('id', '!=', $clawback->landlord_id) as $member) {
            $this->notifications->send($member, NotificationCode::PayoutClawbackRecorded, $params + [
                'landlord' => trim((string) $landlord?->full_name),
            ], $target);
        }

        if ($landlord !== null) {
            $this->notifications->send($landlord, NotificationCode::PayoutClawbackRecordedLandlord, $params, $target);
        }
    }

    private function property(object $clawback): ?Property
    {
        return match ($clawback->refunded_payment_type) {
            LeasePayment::class => LeasePayment::query()->with('lease.property')->find($clawback->refunded_payment_id)?->lease?->property,
            BookingPayment::class => BookingPayment::query()->with('booking.property')->find($clawback->refunded_payment_id)?->booking?->property,
            Invoice::class => Invoice::query()->with('invoiceable.property')->find($clawback->refunded_payment_id)?->invoiceable?->property,
            default => null,
        };
    }
}
