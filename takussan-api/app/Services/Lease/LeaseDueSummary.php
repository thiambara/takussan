<?php

namespace App\Services\Lease;

use App\Models\Lease;
use App\Models\LeasePayment;
use App\Services\Dashboard\CollectedPayments;
use App\Services\Payments\NextDueNotice;
use App\Services\Reporting\OverdueInstalment;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * TCK-2642 — le résumé d'échéance d'un bail (`include=due_summary`), posé pour une page en UNE
 * requête, sur les échéances que le locataire doit encore (la règle *Impayé*,
 * {@see CollectedPayments::leaseOwed()} : dues, hors restitution de caution) :
 *
 * - `overdue_count` / `overdue_amount` : celles en retard, à la règle de l'historique et de la
 *   balance âgée ({@see OverdueInstalment::daysLate()} — échue avant aujourd'hui, heure de Dakar),
 *   comptées au RESTE DÛ. C'est ce que la fiche recomptait sur `is_overdue` (`LeaseDetail.tsx`) ;
 * - `late_fees_outstanding_amount` (TCK-4073) : les pénalités de retard restant dues, comptées à part ;
 * - `next_due` : la prochaine à venir (échéance aujourd'hui ou plus tard, reste dû > 0) —
 *   `{due_date, amount, status, payment_type}`, `amount` au reste dû ; `null` s'il n'y en a pas ;
 * - `next_due_notice_date` (TCK-2915) : la date du prochain avis d'échéance (le rappel J-3), lue par
 *   {@see NextDueNotice} — une requête de plus pour la page ; `null` si aucun avis n'attend.
 */
final class LeaseDueSummary
{
    /** @param  Collection<int, Lease>  $leases */
    public static function attach(Collection $leases): void
    {
        if ($leases->isEmpty()) {
            return;
        }

        $today = OverdueInstalment::today();
        $owed = CollectedPayments::leaseOwed()
            ->whereIn('lease_payments.lease_id', $leases->map(fn (Lease $l) => $l->getKey())->all())
            ->orderBy('lease_payments.due_date')
            ->orderBy('lease_payments.id')
            ->get()
            ->groupBy('lease_id');
        // TCK-4073 — les pénalités restant dues, y compris sur un loyer payé : sans elles, la salle du bail disait « à jour ».
        $lateFees = CollectedPayments::lateFeesOutstanding()
            ->whereIn('lease_payments.lease_id', $leases->map(fn (Lease $l) => $l->getKey())->all())
            ->toBase()
            ->selectRaw('lease_payments.lease_id, SUM('.CollectedPayments::LATE_FEE_OUTSTANDING_SQL.') AS total')
            ->groupBy('lease_payments.lease_id')
            ->pluck('total', 'lease_id');
        // TCK-2915 — la date du prochain avis d'échéance, une requête pour la page.
        $notices = NextDueNotice::forLeases($leases->map(fn (Lease $l) => (int) $l->getKey())->values()->all());

        foreach ($leases as $lease) {
            /** @var Collection<int, LeasePayment> $payments */
            $payments = $owed->get($lease->getKey(), collect());
            $overdue = $payments->filter(fn (LeasePayment $p) => OverdueInstalment::daysLate($p, $today) !== null);
            $next = $payments->first(fn (LeasePayment $p) => $p->due_date !== null
                && $p->due_date->toDateString() >= $today && (float) $p->remaining_amount > 0);

            $lease->setDueSummary([
                'next_due' => $next === null ? null : [
                    'due_date' => CarbonImmutable::parse($next->due_date),
                    'amount' => round((float) $next->remaining_amount, 2),
                    'status' => $next->status->value,
                    'payment_type' => $next->payment_type?->value,
                ],
                'overdue_count' => $overdue->count(),
                'overdue_amount' => round((float) $overdue->sum(fn (LeasePayment $p) => (float) $p->remaining_amount), 2),
                'late_fees_outstanding_amount' => round((float) ($lateFees[$lease->getKey()] ?? 0), 2),
                'next_due_notice_date' => isset($notices[$lease->getKey()]) ? CarbonImmutable::parse($notices[$lease->getKey()]) : null,
            ]);
        }
    }
}
