<?php

namespace App\Services\Lease;

use App\Exceptions\ApiError;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\User;
use App\Services\Messaging\FilDeLObjet;
use App\Services\Model\LeaseService;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

/**
 * TCK-1151 (P81.01) — à la sortie du locataire (confirmation de la résiliation
 * anticipée), les échéances de loyer dont la période commence APRÈS la date de sortie
 * ne sont plus dues : elles passent `cancelled`, tracées dans `activity_log`
 * (`lease_termination_schedule_cancelled`). Avant, elles restaient `pending` : pénalité de retard,
 * relance et paiement en ligne continuaient après le départ (`docs/models-spec.md` § 14 : le loyer
 * reste dû jusqu'à la date d'effet, pas au-delà).
 *
 * Mêmes règles que la relève d'un renouvellement (`LeaseRenewalService::handOver`) :
 * - une échéance postérieure déjà engagée (réglée, en partie réglée, pénalité payée, checkout
 *   ouvert) ne s'annule pas en silence : 409 `lease.termination_overlaps_paid_schedule`, avec les
 *   échéances en cause, et la sortie est refusée ; le remboursement reste un geste humain ;
 * - seules les échéances `pending`, `late` et `failed` s'annulent.
 *
 * L'échéance à cheval sur la date de sortie (période commencée au plus tard ce jour-là) reste due
 * en entier : aucun prorata, choix le plus étroit de la piste.
 *
 * L'appelant tient le verrou de la ligne du bail, dans sa transaction.
 */
class LeaseExitScheduleService
{
    public function __construct(private readonly LeaseRenewalService $renewals) {}

    public function cancelAfterExit(Lease $lease, CarbonInterface $exitDate, ?User $actor): void
    {
        // Une échéance déjà annulée ou remboursée ne compte plus.
        $dues = $this->rentDuesAfter($lease, $exitDate)
            ->reject(fn (LeasePayment $due) => in_array($due->status, [PaymentStatus::Cancelled, PaymentStatus::Refunded], true));

        $engaged = $dues
            ->filter(fn (LeasePayment $due) => $this->renewals->isEngaged($due))
            ->map(fn (LeasePayment $due) => [
                'id' => $due->id,
                'reference_number' => $due->reference_number,
                'due_date' => $due->due_date?->toDateString(),
                'status' => $due->status instanceof PaymentStatus ? $due->status->value : $due->status,
            ])
            ->values()
            ->all();

        if ($engaged !== []) {
            throw (new ApiError(409, 'lease.termination_overlaps_paid_schedule'))->with(['payments' => $engaged]);
        }

        $cancelled = [];
        foreach ($dues as $due) {
            if (in_array($due->status, LeaseRenewalService::CANCELLABLE_DUE_STATUSES, true)) {
                $due->update(['status' => PaymentStatus::Cancelled]);
                $cancelled[] = $due;
            }
        }

        $deposits = $this->cancelOpenDeposit($lease);
        // TCK-3743 (P321.02) — ce que le fil avait annoncé à payer ne l'est plus.
        app(FilDeLObjet::class)->clorePourLesEcheances($lease, [...$cancelled, ...$deposits]);

        $cancelled = array_column($cancelled, 'reference_number');
        $cancelledDeposits = array_column($deposits, 'reference_number');

        if ($cancelled !== [] || $cancelledDeposits !== []) {
            $properties = ['exit_date' => $exitDate->toDateString(), 'cancelled' => $cancelled];
            if ($cancelledDeposits !== []) {
                $properties['cancelled_deposits'] = $cancelledDeposits;
            }
            activity('Lease')
                ->performedOn($lease)
                ->causedBy($actor)
                ->withProperties($properties)
                ->event('lease_termination_schedule_cancelled')
                ->log('lease_termination_schedule_cancelled');
        }
    }

    /**
     * TCK-607 (reliquat d'E11) — la reprise d'un bail DÉJÀ sorti avant TCK-1151 (2026-10-21) : mêmes
     * règles que {@see cancelAfterExit()}, sauf qu'une échéance postérieure engagée ne fait rien
     * refuser — la sortie a eu lieu. Elle est laissée telle quelle et RENDUE à l'appelant, qui la
     * signale (le remboursement reste un geste humain) ; les autres s'annulent quand même.
     * Idempotente : une seconde passe ne trouve plus rien d'annulable et ne journalise rien.
     *
     * L'appelant tient le verrou de la ligne du bail, dans sa transaction.
     *
     * @return array{cancelled: list<string>, cancelled_deposits: list<string>, engaged: list<string>}
     */
    public function repairAfterExit(Lease $lease, CarbonInterface $exitDate): array
    {
        $dues = $this->rentDuesAfter($lease, $exitDate)
            ->filter(fn (LeasePayment $due) => in_array($due->status, LeaseRenewalService::CANCELLABLE_DUE_STATUSES, true)
                || $this->renewals->isEngaged($due));

        $cancelled = [];
        $engaged = [];
        foreach ($dues as $due) {
            if (in_array($due->status, [PaymentStatus::Cancelled, PaymentStatus::Refunded], true)) {
                continue;
            }
            if ($this->renewals->isEngaged($due)) {
                $engaged[] = $due->reference_number;

                continue;
            }
            $due->update(['status' => PaymentStatus::Cancelled]);
            $cancelled[] = $due->reference_number;
        }

        $cancelledDeposits = array_column($this->cancelOpenDeposit($lease), 'reference_number');

        if ($cancelled !== [] || $cancelledDeposits !== []) {
            $properties = ['exit_date' => $exitDate->toDateString(), 'cancelled' => $cancelled, 'repair' => 'TCK-607'];
            if ($cancelledDeposits !== []) {
                $properties['cancelled_deposits'] = $cancelledDeposits;
            }
            activity('Lease')
                ->performedOn($lease)
                ->withProperties($properties)
                ->event('lease_termination_schedule_cancelled')
                ->log('lease_termination_schedule_cancelled');
        }

        return ['cancelled' => $cancelled, 'cancelled_deposits' => $cancelledDeposits, 'engaged' => $engaged];
    }

    /**
     * TCK-2375 (P04.10) — l'échéance de caution encore due (`pending`, `late`, `failed`) s'annule à la
     * sortie, quelle que soit sa date : un locataire parti n'en est ni relancé ni invité à la payer.
     * Réglée, en partie réglée ou sous un checkout ouvert, elle reste telle quelle, sans refuser la
     * sortie : l'encaissé se rend par la restitution.
     *
     * @return list<LeasePayment> les échéances annulées
     */
    private function cancelOpenDeposit(Lease $lease): array
    {
        $cancelled = [];
        $deposits = LeasePayment::query()
            ->where('lease_id', $lease->id)
            ->where('payment_type', LeasePaymentType::Deposit->value)
            ->whereIn('status', array_map(fn (PaymentStatus $s) => $s->value, LeaseRenewalService::CANCELLABLE_DUE_STATUSES))
            ->orderBy('id')
            ->lockForUpdate()
            ->get();
        foreach ($deposits as $deposit) {
            if (! $this->renewals->isEngaged($deposit)) {
                $deposit->update(['status' => PaymentStatus::Cancelled]);
                $cancelled[] = $deposit;
            }
        }

        return $cancelled;
    }

    /**
     * Les échéances de loyer dont la période commence après la date de sortie (à défaut de
     * période, l'échéance elle-même). TCK-2679 — et celles de charges, appelées à côté du loyer :
     * un locataire parti ne doit pas plus les unes que les autres.
     *
     * @return Collection<int, LeasePayment>
     */
    private function rentDuesAfter(Lease $lease, CarbonInterface $exitDate): Collection
    {
        $exit = $exitDate->toDateString();

        return LeasePayment::query()
            ->where('lease_id', $lease->id)
            ->whereIn('payment_type', LeaseService::SCHEDULED_PERIOD_TYPES)
            ->where(function ($q) use ($exit) {
                $q->whereDate('period_start', '>', $exit)
                    ->orWhere(fn ($q) => $q->whereNull('period_start')->whereDate('due_date', '>', $exit));
            })
            ->orderBy('due_date')
            ->lockForUpdate()
            ->get();
    }
}
