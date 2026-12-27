<?php

namespace App\Services\Lease;

use App\Domain\Settings\EditablePlatformSettings;
use App\Events\Lease\LeasePaymentLateFeeApplied;
use App\Models\Enums\Currency;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Setting;
use App\Services\Admin\PlatformSettingService;
use App\Services\Admin\TempsDeMaintenance;
use App\Services\Agency\PresenceDansLAgence;
use App\Services\Agency\TempsDeSuspension;
use App\Services\Payments\PaymentGatewayService;
use App\Support\ScopedSetting;
use Carbon\Carbon;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

/**
 * TCK-087 — Calculates and applies late-fee penalties on overdue lease
 * payments.
 *
 * Per-lease config drives the rate and grace window:
 *   - `Lease.late_fee_percent`     null/0  → no penalty
 *   - `Lease.late_fee_grace_days`  null    → 0 days grace ; prolongé par une maintenance (TCK-3488)
 *     ou par une suspension de l'agence, si l'échéance ne se paie pas en ligne (TCK-3613) ; il court depuis la plus
 *     tardive de l'échéance et de la signature du bail (TCK-3621)
 *
 * The basis is the **remaining amount** (`amount - paid_amount`) — partial
 * payments only attract a penalty on what is still owed.
 *
 * A cap can be set via `Setting('late_fees.cap_percent')` — the lease's agency row, else the
 * global one (TCK-600, verif-600 H1) — (treated
 * as % of `amount`) — applied as an upper clamp on the computed fee.
 *
 * Idempotency: once `late_fee_applied_at` is set on a `LeasePayment`,
 * the calculator never re-applies. There is at most one penalty per
 * payment row.
 */
class LateFeeCalculator
{
    /**
     * Compute the penalty amount that *would* be applied right now,
     * without persisting anything. Returns 0 when not applicable
     * (no config, in grace, already applied, terminal status, etc.).
     */
    public function compute(LeasePayment $payment, ?CarbonInterface $now = null): float
    {
        if (! $this->isApplicable($payment, $now)) {
            return 0.0;
        }

        $lease = $payment->lease;
        $percent = (float) ($lease->late_fee_percent ?? 0);

        $base = $this->base($payment);
        if ($base <= 0.0) {
            return 0.0;
        }

        // TCK-593 — arrondie à l'UNITÉ de la devise, au plus proche, la moitié vers le haut : une
        // devise sans sous-unité (XOF) se compte en unités entières. Une pénalité de 7 500,05
        // était transmise au fournisseur, qui encaissait 7 500, puis le webhook était refusé pour
        // sous-paiement — le locataire, débité, voyait encore « Payer ».
        $fee = round($base * $percent / 100, $this->decimalPlaces($payment), PHP_ROUND_HALF_UP);

        return $this->applyCap($payment, $fee);
    }

    protected function decimalPlaces(LeasePayment $payment): int
    {
        return Currency::decimalPlacesOf($payment->currency ?? $payment->lease?->currency);
    }

    /**
     * True when the payment is past its grace window ({@see self::finDeGrace()}), has a
     * non-zero `late_fee_percent` on its lease, hasn't already been
     * penalised, and is in an open status (`pending` / `partially_paid`
     * / `late`).
     */
    public function isApplicable(LeasePayment $payment, ?CarbonInterface $now = null): bool
    {
        if ($payment->late_fee_applied_at !== null) {
            return false;
        }

        // TCK-1149 (P81.03) — la pénalité est celle d'une échéance de loyer (`docs/features.md`
        // § 1.4) : ni l'indemnité de résiliation, ni la caution, ni les charges, ni une
        // régularisation n'en portent.
        if ($payment->payment_type !== LeasePaymentType::Rent) {
            return false;
        }

        $lease = $payment->lease;
        if (! $lease instanceof Lease) {
            return false;
        }

        $percent = (float) ($lease->late_fee_percent ?? 0);
        if ($percent <= 0.0) {
            return false;
        }

        $openStatuses = [
            PaymentStatus::Pending,
            PaymentStatus::PartiallyPaid,
            PaymentStatus::Late,
        ];
        if (! in_array($payment->status, $openStatuses, true)) {
            return false;
        }

        if ($payment->due_date === null) {
            return false;
        }

        $now = $now ? Carbon::instance($now) : now();

        // TCK-3488 (P294.05, ADR-0147) — la fenêtre de maintenance qui a couvert le dernier soir rend un jour de grâce.
        $fin = $this->finDeGrace($payment);

        return $now->greaterThan(app(TempsDeMaintenance::class)->graceProlongee($fin, $now))
            && ! $this->retenueParUneSuspension($payment, $fin, $now);
    }

    /**
     * TCK-3613 (P295.02 ; ADR-0048, amendement du 2026-12-25) — l'agence suspendue n'encaisse pas : une échéance qui ne se
     * paie pas en ligne ne porte aucune pénalité tant qu'elle l'est, et sa grâce est ensuite repoussée de la durée de la
     * suspension. Payable en ligne, elle garde ses règles : le locataire pouvait payer.
     */
    private function retenueParUneSuspension(LeasePayment $payment, Carbon $fin, CarbonInterface $now): bool
    {
        $agence = $payment->lease?->agency_id;
        if ($agence === null || $this->payableEnLigne($payment)) {
            return false;
        }
        $suspension = app(TempsDeSuspension::class);
        // TCK-3730 (P318.03) — fermée et sans aucun personnel actif, elle n'encaisse pas davantage.
        if ($suspension->estSuspendue((int) $agence) || PresenceDansLAgence::fermeeSansPersonnel((int) $agence)) {
            return true;
        }
        $rendue = $suspension->echeanceRendue((int) $agence, $this->debutDeGrace($payment), $fin);

        return $now <= app(TempsDeMaintenance::class)->graceProlongee($rendue, $now);
    }

    private function payableEnLigne(LeasePayment $payment): bool
    {
        $passerelle = app(PaymentGatewayService::class);

        return $passerelle->isPayable($payment) && $passerelle->availableProviders($payment) !== [];
    }

    /**
     * TCK-3488 — `$now` tombe dans un jour de grâce rendu par une fenêtre de maintenance : ni pénalité, ni relance de
     * retard. Vrai aussi d'un bail sans pénalité, et des charges appelées avec le loyer.
     */
    public function dansUnJourDeGraceRendu(LeasePayment $payment, CarbonInterface $now): bool
    {
        if ($payment->due_date === null) {
            return false;
        }
        $fin = $this->finDeGrace($payment);

        return $now > $fin && $now <= app(TempsDeMaintenance::class)->graceProlongee($fin, $now);
    }

    private function finDeGrace(LeasePayment $payment): Carbon
    {
        return $this->debutDeGrace($payment)->addDays((int) ($payment->lease?->late_fee_grace_days ?? 0));
    }

    /**
     * TCK-3621 (P299.01 ; ADR-0039, amendement du 2026-12-25) — la plus tardive de l'échéance et du jour de la signature :
     * un loyer échu avant la signature ne pouvait pas se payer à temps.
     */
    private function debutDeGrace(LeasePayment $payment): Carbon
    {
        $echeance = Carbon::parse($payment->due_date)->copy();
        $signature = $payment->lease?->signed_at;

        return $signature === null ? $echeance : $echeance->max($signature->copy()->startOfDay());
    }

    /**
     * Apply the calculated penalty: persist on the payment, dispatch the
     * `LeasePaymentLateFeeApplied` event, and write an ActivityLog entry.
     * Returns the amount applied (0 when nothing changed).
     */
    public function apply(LeasePayment $payment, ?CarbonInterface $now = null): float
    {
        if (! $this->isApplicable($payment, $now)) {
            return 0.0;
        }

        $now = $now ? Carbon::instance($now) : now();

        // Guard against concurrent invocations (manual dispatch outside the
        // scheduler's `withoutOverlapping` lock) by re-checking inside a
        // row-level transaction. Without this, two workers can both read
        // `late_fee_applied_at = null` and both write a fee.
        return DB::transaction(function () use ($payment, $now) {
            $locked = LeasePayment::query()
                ->whereKey($payment->id)
                ->lockForUpdate()
                ->first();

            // VERIF-596 passe 6 (m-h) — rejugé sous verrou : une échéance réglée ou annulée (par un
            // renouvellement) depuis la sélection du job ne prend pas de pénalité.
            if ($locked === null || $locked->late_fee_applied_at !== null
                || ! in_array($locked->status, [PaymentStatus::Pending, PaymentStatus::PartiallyPaid, PaymentStatus::Late], true)) {
                return 0.0;
            }

            // TCK-2310 (P229.05) — montant et base se calculent sur la ligne relue : un paiement
            // partiel posé depuis la lecture du lot réduit le restant dû, donc la pénalité.
            $amount = $this->compute($locked, $now);
            if ($amount <= 0.0) {
                return 0.0;
            }
            $percent = (float) ($locked->lease->late_fee_percent ?? 0);
            $base = $this->base($locked);

            $locked->forceFill([
                'late_fee_amount' => $amount,
                'late_fee_applied_at' => $now,
                'status' => PaymentStatus::Late,
            ])->save();

            activity('LeasePayment')
                ->performedOn($locked)
                ->withProperties([
                    'amount' => $amount,
                    'percent' => $percent,
                    'base' => $base,
                ])
                ->event('late_fee_applied')
                ->log('late_fee_applied');

            LeasePaymentLateFeeApplied::dispatch($locked->fresh(), $amount, $percent, $base);

            return $amount;
        });
    }

    /**
     * Remaining amount that the late-fee is computed against.
     */
    protected function base(LeasePayment $payment): float
    {
        $remaining = (float) $payment->remaining_amount;

        return $remaining > 0.0 ? round($remaining, 2) : 0.0;
    }

    /**
     * Optional cap from `Setting('late_fees.cap_percent')` — the lease's agency row, else the global
     * one (TCK-600, verif-600 H1) —
     * treated as a % of `amount` (the original due, not the remaining).
     */
    protected function applyCap(LeasePayment $payment, float $fee): float
    {
        $cap = $this->capPercent($payment->lease?->agency_id);
        if ($cap === null) {
            return $fee;
        }

        $ceiling = round(((float) $payment->amount) * $cap / 100, $this->decimalPlaces($payment), PHP_ROUND_HALF_UP);

        return min($fee, $ceiling);
    }

    /**
     * TCK-779 (P02.13) — le plafond lu, par agence, pour la vie de l'instance : `ApplyLateFeesJob`
     * en résout une par passage et boucle par échéance, sur une valeur constante pour l'agence.
     *
     * @var array<int|string, float|null>
     */
    private array $capByAgency = [];

    protected function capPercent(?int $agencyId = null): ?float
    {
        $cle = $agencyId ?? 'sans-agence';
        if (! array_key_exists($cle, $this->capByAgency)) {
            $this->capByAgency[$cle] = $this->readCapPercent($agencyId);
        }

        return $this->capByAgency[$cle];
    }

    private function readCapPercent(?int $agencyId): ?float
    {
        // TCK-600 (verif-600 H1) — le réglage de l'agence du bail, sinon le global.
        // TCK-651 (ADR-0065) — le global et l'absence de plafond par défaut viennent du catalogue.
        $value = ScopedSetting::value('late_fees.cap_percent', $agencyId,
            app(PlatformSettingService::class)->getValue('late_fees.cap_percent'));

        if ($value === null || $value === '') {
            return null;
        }

        // TCK-964 (P47.04) — dans les bornes du catalogue (0 à 100 %), pour une ligne écrite avant sa
        // règle : un plafond négatif rendait une pénalité négative.
        return EditablePlatformSettings::clamp('late_fees.cap_percent', (float) $value);
    }
}
