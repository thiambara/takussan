<?php

namespace App\Console\Commands\Payouts;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\BookingPayment;
use App\Models\Enums\PaymentStatus;
use App\Models\LeasePayment;
use App\Models\User;
use App\Services\Model\NotificationService;
use App\Services\Payout\BeneficiaireDuReversement;
use App\Services\Payout\FacturesDuBailleur;
use App\Services\Payout\OwnerStatementService;
use App\Services\Payout\OwnerStatementSnapshots;
use App\Services\Payout\PayoutCalculator;
use App\Services\Payout\PiecesGardees;
use App\Support\Logging\SafeExceptionContext;
use Illuminate\Console\Command;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * TCK-594 (ADR-0039 §3) — le 1er du mois, chaque bailleur qui a eu des encaissements le mois
 * précédent est avisé que son relevé de gérance est disponible (une fois par agence et par mois).
 *
 * Le relevé lui-même n'est pas joint : il se lit à la demande (`GET /api/owner-statements`).
 * TCK-2321 (P177.05 ; ADR-0039, amendement du 2026-10-25) — l'avis écrit l'instantané du relevé
 * envoyé, que le mois clos sert ensuite ; le premier reste ({@see OwnerStatementSnapshots::record()}).
 * L'idempotence d'une relance tient au cache (`Cache::add`, 40 jours) : un cache vidé entre deux
 * exécutions du même mois renverrait l'avis — c'est un avis, pas l'argent — mais pas l'instantané.
 *
 * TCK-3629 (P299.09 ; ADR-0039, amendement du 2026-12-25) — sans `--period`, l'avant-dernier mois est repris ensuite, une
 * fois, pour un loyer daté de ce mois mais saisi après son passage. Un bailleur déjà avisé garde son rectificatif.
 *
 * TCK-3230 (P268.02) — la commande est mensuelle et passe sur toutes les agences : un bailleur dont le relevé
 * échoue n'arrête pas les autres. Sa marque est rendue, donc une relance le reprend, et la commande sort en échec.
 */
class SendOwnerStatements extends Command
{
    protected $signature = 'payouts:send-owner-statements {--period= : YYYY-MM, le mois précédent par défaut et le rattrapage de celui qui le précède}';

    protected $description = 'Avise les bailleurs que leur relevé de gérance du mois est disponible.';

    public function handle(NotificationService $notifications, OwnerStatementSnapshots $snapshots): int
    {
        if ($this->option('period')) {
            return $this->aviser($this->option('period'), false, $notifications, $snapshots) ? self::SUCCESS : self::FAILURE;
        }

        $precedent = $this->aviser(now()->subMonthNoOverflow()->format('Y-m'), false, $notifications, $snapshots);
        $rattrape = $this->aviser(now()->subMonthsNoOverflow(2)->format('Y-m'), true, $notifications, $snapshots);

        return $precedent && $rattrape ? self::SUCCESS : self::FAILURE;
    }

    /**
     * @param  bool  $rattrapage  vrai : seulement les bailleurs qui n'ont ni instantané ni marque d'envoi de ce mois
     * @return bool faux si un relevé a échoué
     */
    private function aviser(string $period, bool $rattrapage, NotificationService $notifications, OwnerStatementSnapshots $snapshots): bool
    {
        [$start, $end] = OwnerStatementService::period($period);
        $sent = 0;
        $failures = 0;

        $pairs = LeasePayment::query()
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->where('lease_payments.status', PaymentStatus::Paid->value)
            ->whereIn('lease_payments.payment_type', array_map(fn ($t) => $t->value, PayoutCalculator::LEASE_TYPES))
            ->whereBetween('lease_payments.paid_at', [$start, $end])
            ->whereNotNull('leases.agency_id')
            // TCK-3982 — un bailleur ne reçoit pas de relevé pour un bien que l'agence garde.
            ->where(fn (Builder $q) => PiecesGardees::horsDuReleve($q, 'leases', 'landlord_id'))
            ->distinct()
            ->get(['leases.agency_id', 'leases.landlord_id']);

        // P177.04 (TCK-1783) — les acomptes de séjour sont des encaissements du relevé
        // (`PayoutCalculator::bookingPayments`) : leur bailleur est celui du bien.
        $pairs = $pairs->concat(BookingPayment::query()
            ->join('bookings', 'bookings.id', '=', 'booking_payments.booking_id')
            ->join('properties', 'properties.id', '=', 'bookings.property_id')
            ->where('booking_payments.status', PaymentStatus::Paid->value)
            ->whereIn('booking_payments.payment_type', array_map(fn ($t) => $t->value, PayoutCalculator::BOOKING_TYPES))
            ->whereBetween('booking_payments.paid_at', [$start, $end])
            ->whereNotNull('bookings.agency_id')
            ->whereNotNull('properties.user_id')
            ->where(fn (Builder $q) => PiecesGardees::horsDuReleve($q, 'properties', 'user_id'))
            ->distinct()
            ->get(['bookings.agency_id', 'properties.user_id as landlord_id']));

        // P355.01, P355.04 — l'indemnité de départ et la retenue sur caution, souvent seules du mois : le bail est fini.
        $pairs = $pairs->concat(FacturesDuBailleur::reglees()
            ->whereBetween('invoices.paid_at', [$start, $end])
            ->whereNotNull('leases.agency_id')
            ->where(fn (Builder $q) => PiecesGardees::horsDuReleve($q, 'leases', 'landlord_id'))
            ->select(['leases.agency_id', 'leases.landlord_id'])->distinct()->get());

        foreach ($pairs as $pair) {
            $landlord = User::query()->find($pair->landlord_id);
            $agency = Agency::query()->find($pair->agency_id);
            // TCK-997 (P50.02, Q1) — l'avis suit le reversement : bailleur, ou personnel actif d'un
            // bien que l'agence garde ; jamais un compte qui n'est ni l'un ni l'autre.
            if ($landlord === null || $agency === null || ! BeneficiaireDuReversement::est($landlord, (int) $agency->id)) {
                continue;
            }
            if ($rattrapage && $snapshots->exists($agency, $landlord, $period)) {
                continue;
            }

            $marque = "owner-statement-notified:{$period}:{$agency->id}:{$landlord->id}";
            if (! Cache::add($marque, true, now()->addDays(40))) {
                continue;
            }

            try {
                $snapshots->record($agency, $landlord, $period, now());
                $notifications->send($landlord, NotificationCode::OwnerStatementAvailable, ['period' => $period]);
            } catch (Throwable $e) {
                $failures++;
                Cache::forget($marque);
                Log::error('[owner-statements] relevé en échec', [
                    'agency_id' => $agency->id, 'landlord_id' => $landlord->id, 'period' => $period,
                ] + SafeExceptionContext::of($e));

                continue;
            }
            $sent++;
        }

        $this->info("{$sent} avis envoyé(s) pour {$period}, {$failures} en échec.");

        return $failures === 0;
    }
}
