<?php

namespace App\Jobs\Accounting;

use App\Models\BankStatementLine;
use App\Models\BookingPayment;
use App\Models\Enums\BankStatementLineDirection;
use App\Models\Enums\PaymentStatus;
use App\Models\Invoice;
use App\Models\LeasePayment;
use App\Services\Accounting\DoublonsARapprocher;
use App\Services\Accounting\ReconciliationMatcher;
use App\Services\Accounting\ReconciliationOverviewService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Carbon;

/**
 * TCK-3463 (P281.07, décision du porteur) — un encaissement saisi à la main APRÈS l'import du relevé : ses lignes
 * n'étaient plus jamais rejugées, puisque seule la lecture du fichier lançait le rapprochement. TCK-3739 (P315.04) — un
 * paiement en ligne qui se solde aussi, la pénalité payée seule comprise.
 *
 * Rejoue les seules lignes `unmatched` des relevés ouverts de l'agence que ce paiement peut expliquer : même
 * montant, même devise, dans la fenêtre du rapprochement. {@see MatchBankStatementLinesJob} juge ensuite chacune
 * contre TOUS les candidats, comme à l'import : une ligne devenue ambiguë ne propose rien. Rien ne se confirme seul.
 *
 * Idempotent : une ligne déjà proposée, confirmée ou ignorée n'est pas relue.
 */
class RematchAfterManualSettlementJob implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public array $backoff = [30, 120];

    /** ⚠ Strictement inférieur au `retry_after` de la connexion (90 s, `config/queue.php`). */
    public int $timeout = 75;

    /**
     * {@see LeasePayment::PART_LATE_FEE} pour la pénalité payée seule, {@see DoublonsARapprocher::part()} pour un doublon, ou rien. Hors du constructeur : une tâche déjà en
     * file au déploiement se relit sans cette propriété, et garde alors sa valeur par défaut.
     */
    public ?string $part = null;

    /** @param  class-string<LeasePayment|BookingPayment|Invoice>  $paymentType */
    public function __construct(public string $paymentType, public int $paymentId)
    {
        $this->onQueue('reconciliation');
        $this->afterCommit();
    }

    public static function pour(LeasePayment|BookingPayment $payment): void
    {
        self::dispatch($payment::class, (int) $payment->getKey());
    }

    /** La pénalité payée seule en ligne : son propre versement, à son montant et à sa date (TCK-2793). */
    public static function pourLaPenaliteSeule(LeasePayment $payment): void
    {
        $job = new self($payment::class, (int) $payment->getKey());
        $job->part = LeasePayment::PART_LATE_FEE;
        dispatch($job);
    }

    /** ADR-0159, point 10 — le doublon entier que l'agence a encaissé : son propre crédit, à son montant et à sa date. */
    public static function pourLeDoublon(LeasePayment|BookingPayment|Invoice $payment, int $indice): void
    {
        $job = new self($payment::class, (int) $payment->getKey());
        $job->part = DoublonsARapprocher::part($indice);
        dispatch($job);
    }

    public function handle(): void
    {
        /** @var LeasePayment|BookingPayment|Invoice|null $payment */
        $payment = $this->paymentType::query()->find($this->paymentId);
        $agencyId = $payment instanceof Invoice ? $payment->agency_id : $payment?->auditAgencyId();
        $doublon = $payment !== null ? DoublonsARapprocher::entree($payment, $this->part) : null;
        if ($payment === null || $agencyId === null || ($doublon === null && $payment->status !== PaymentStatus::Paid)) {
            return;
        }

        $penalite = $this->part === LeasePayment::PART_LATE_FEE && $payment instanceof LeasePayment;
        $date = match (true) {
            $doublon !== null => Carbon::parse($doublon['at']),
            $penalite => $payment->late_fee_paid_at,
            default => $payment->paid_at,
        };
        $amount = match (true) {
            $doublon !== null => (float) $doublon['amount'],
            $penalite => $payment->lateFeeAloneSettlement()['amount'] ?? null,
            $payment instanceof LeasePayment => $payment->expectedBankAmount(),
            default => (float) $payment->amount,
        };
        if ($date === null || $amount === null) {
            return;
        }
        $jours = ReconciliationMatcher::WINDOW_DAYS;

        BankStatementLine::query()
            ->unmatched()
            ->where('direction', BankStatementLineDirection::Credit)
            ->where('currency', $payment->currency instanceof \BackedEnum ? $payment->currency->value : $payment->currency)
            ->whereRaw('ABS(amount - ?) < 0.01', [$amount])
            ->whereBetween('posted_at', [$date->copy()->subDays($jours), $date->copy()->addDays($jours)])
            ->whereHas('statement', fn (Builder $q) => $q->where('agency_id', $agencyId)
                ->whereIn('status', ReconciliationOverviewService::OPEN_STATEMENT_STATUSES))
            ->orderBy('id')
            ->get(['id', 'bank_statement_id'])
            ->groupBy('bank_statement_id')
            ->each(function ($lines, int $statementId): void {
                foreach ($lines->pluck('id')->map(fn ($id) => (int) $id)->chunk(MatchBankStatementLinesJob::LOT) as $lot) {
                    MatchBankStatementLinesJob::dispatch($statementId, $lot->values()->all());
                }
            });
    }
}
