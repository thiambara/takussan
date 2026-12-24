<?php

namespace App\Jobs\Accounting;

use App\Models\BankStatementLine;
use App\Models\BookingPayment;
use App\Models\Enums\BankStatementLineDirection;
use App\Models\Enums\PaymentStatus;
use App\Models\LeasePayment;
use App\Services\Accounting\ReconciliationMatcher;
use App\Services\Accounting\ReconciliationOverviewService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Foundation\Queue\Queueable;

/**
 * TCK-3463 (P281.07, décision du porteur) — un encaissement saisi à la main APRÈS l'import du relevé : ses lignes
 * n'étaient plus jamais rejugées, puisque seule la lecture du fichier lançait le rapprochement.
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

    /** @param  class-string<LeasePayment|BookingPayment>  $paymentType */
    public function __construct(public string $paymentType, public int $paymentId)
    {
        $this->onQueue('reconciliation');
        $this->afterCommit();
    }

    public static function pour(LeasePayment|BookingPayment $payment): void
    {
        self::dispatch($payment::class, (int) $payment->getKey());
    }

    public function handle(): void
    {
        /** @var LeasePayment|BookingPayment|null $payment */
        $payment = $this->paymentType::query()->find($this->paymentId);
        $agencyId = $payment?->auditAgencyId();
        if ($payment === null || $agencyId === null || $payment->status !== PaymentStatus::Paid || $payment->paid_at === null) {
            return;
        }

        $amount = $payment instanceof LeasePayment ? $payment->expectedBankAmount() : (float) $payment->amount;
        $jours = ReconciliationMatcher::WINDOW_DAYS;

        BankStatementLine::query()
            ->unmatched()
            ->where('direction', BankStatementLineDirection::Credit)
            ->where('currency', $payment->currency instanceof \BackedEnum ? $payment->currency->value : $payment->currency)
            ->whereRaw('ABS(amount - ?) < 0.01', [$amount])
            ->whereBetween('posted_at', [$payment->paid_at->copy()->subDays($jours), $payment->paid_at->copy()->addDays($jours)])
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
