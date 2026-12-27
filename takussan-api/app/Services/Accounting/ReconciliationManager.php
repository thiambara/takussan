<?php

namespace App\Services\Accounting;

use App\Events\Accounting\BankStatementFinalized;
use App\Events\Accounting\BankStatementLineMatched;
use App\Models\Agency;
use App\Models\BankStatement;
use App\Models\BankStatementLine;
use App\Models\BookingPayment;
use App\Models\Enums\BankStatementLineDirection;
use App\Models\Enums\BankStatementLineMatchStatus;
use App\Models\Enums\BankStatementStatus;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Enums\PlatformPayoutStatus;
use App\Models\Invoice;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\PlatformPayout;
use App\Models\ReconciliationIgnoredPayment;
use App\Models\User;
use App\Services\Billing\PlatformPayoutService;
use App\Services\Model\InvoiceService;
use App\Services\Payments\DuplicatePayments;
use Illuminate\Contracts\Events\Dispatcher;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * TCK-3196 (P258.07) — l'ordre des verrous de toute écriture : le ou les PAIEMENTS, puis les LIGNES, chacun
 * par (type, identifiant) croissant. Sans le verrou du paiement, deux confirmations sur deux lignes ne
 * s'attendaient pas et le rapprochaient deux fois. `IgnoredPaymentService` suit le même ordre.
 */
class ReconciliationManager
{
    /** Le seuil d'une confirmation EN LOT, en pourcentage : celui du front (`SEUIL_SUR` de `ResteARapprocher`). */
    public const BATCH_MIN_CONFIDENCE = 90;

    private const ALLOWED_PAYMENT_TYPES = [
        BookingPayment::class,
        LeasePayment::class,
        Invoice::class,
        // TCK-593 — un reversement émis, rapproché d'un débit.
        Payout::class,
        // TCK-1421 (P141.02) — le virement de clôture de la plateforme, rapproché d'un crédit.
        PlatformPayout::class,
    ];

    public function __construct(
        private readonly Dispatcher $events,
        private readonly PlatformPayoutService $platformPayouts,
    ) {}

    /**
     * Confirm a match between a bank statement line and a payment.
     *
     * TCK-2793 (ADR-0039, amendement du 2026-11-14, point 5) — `$part = LeasePayment::PART_LATE_FEE`
     * rapproche la pénalité payée SEULE d'une échéance, sa seconde part : ses propres colonnes
     * (`late_fee_bank_reconciled_at`, `late_fee_bank_statement_line_id`), son montant figé, son
     * encaisseur. Le loyer de la même ligne garde son rapprochement. ADR-0159, point 10 — de même pour un doublon
     * (`duplicate:<indice>`, {@see DoublonsARapprocher}) : rapproché, il reste à rembourser.
     */
    public function confirmMatch(BankStatementLine $line, Model $payment, User $caller, ?string $part = null): BankStatementLine
    {
        $statement = $line->statement;
        $doublon = DoublonsARapprocher::entree($payment, $part);
        $lateFee = $part === LeasePayment::PART_LATE_FEE;
        if ($part !== null && $doublon === null && ! ($lateFee && $payment instanceof LeasePayment)) {
            abort_code(422, 'payment.type_unknown');
        }

        // Guard: statement must be open for review
        if (! in_array($statement->status, [BankStatementStatus::ReadyForReview, BankStatementStatus::PartiallyReconciled], true)) {
            throw ValidationException::withMessages([
                'statement' => [__('reconciliation.validation.statement_closed')],
            ]);
        }

        // Guard: same agency
        if ($this->resolvePaymentAgencyId($payment) !== $statement->agency_id) {
            abort_code(403, 'reconciliation.cross_agency');
        }

        // TCK-593 — garde de sens : un crédit est un encaissement, un débit un reversement. Sans
        // elle, un débit de 150 000 se confirmait sur l'échéance de 150 000 qu'il ne paie pas.
        // TCK-594 (VERIF-594 passe 5, P5-2) — la ligne d'une caution rendue décrit une SORTIE : aucun
        // crédit ne lui correspond, et son débit se rapproche de son reversement, jamais d'elle.
        $isPayout = $payment instanceof Payout;
        $isDepositRefund = $payment instanceof LeasePayment && $payment->payment_type === LeasePaymentType::DepositRefund;
        if ($isDepositRefund || $isPayout !== ($line->direction === BankStatementLineDirection::Debit)) {
            throw ValidationException::withMessages([
                'payment_type' => [__('reconciliation.validation.direction_mismatch')],
            ]);
        }

        // TCK-593 (vérification adverse, R9) — un débit ne se rapproche que d'un reversement
        // ÉMIS : un reversement en attente, échoué ou annulé recevait `bank_reconciled_at`, et un
        // débit inexpliqué passait pour un reversement.
        if ($isPayout && $payment->status !== PayoutStatus::Completed) {
            throw ValidationException::withMessages([
                'payment_id' => [__('reconciliation.validation.payout_not_completed')],
            ]);
        }

        // TCK-1421 (P141.02) — un crédit ne se rapproche que d'un virement de la plateforme PAYÉ.
        if ($payment instanceof PlatformPayout && $payment->status !== PlatformPayoutStatus::Paid) {
            throw ValidationException::withMessages([
                'payment_id' => [__('reconciliation.validation.platform_payout_not_paid')],
            ]);
        }

        // P352.04 (ADR-0159, point 10) — une échéance ou un acompte annulé n'attend aucun crédit : celui qui arrive est son doublon.
        if ($part === null && ($payment instanceof LeasePayment || $payment instanceof BookingPayment) && $payment->status === PaymentStatus::Cancelled) {
            throw ValidationException::withMessages([
                'payment_id' => [__('reconciliation.validation.payment_cancelled')],
            ]);
        }

        // TCK-724 (P25.04) — un crédit ne se rapproche que d'une facture envoyée, en retard ou payée :
        // une facture brouillon, annulée ou nulle recevait `bank_reconciled_at`.
        if ($part === null && $payment instanceof Invoice && ! in_array($payment->status, Invoice::RECONCILABLE_STATUSES, true)) {
            throw ValidationException::withMessages([
                'payment_id' => [__('reconciliation.validation.invoice_not_reconcilable')],
            ]);
        }

        // TCK-1415 (P141.01) — un encaissement de la plateforme n'arrive pas seul sur le compte de
        // l'agence : il y arrive fondu dans le net du reversement de la plateforme. La lecture de la
        // clôture (`PlatformPayoutService::isSettledByPlatform`).
        // TCK-2793 — pour la pénalité payée seule, l'encaisseur est celui de SON checkout, jamais
        // celui du loyer : un loyer encaissé par la plateforme laisse rapprocher une pénalité
        // encaissée par l'agence, et inversement.
        if ($doublon !== null) {
            if (! DoublonsARapprocher::rapprochable($doublon)) {
                throw ValidationException::withMessages([
                    'payment_id' => [__(DuplicatePayments::encaisseParLaPlateforme($doublon) ? 'reconciliation.validation.settled_by_platform' : 'reconciliation.validation.duplicate_not_reconcilable')],
                ]);
            }
        } elseif ($lateFee) {
            if ($payment->lateFeeAloneSettlement() === null) {
                throw ValidationException::withMessages([
                    'payment_id' => [__('reconciliation.validation.late_fee_not_reconcilable')],
                ]);
            }
            if ($this->platformPayouts->lateFeeAloneSettledByPlatform($payment)) {
                throw ValidationException::withMessages([
                    'payment_id' => [__('reconciliation.validation.settled_by_platform')],
                ]);
            }
        } elseif (($payment instanceof BookingPayment || $payment instanceof LeasePayment || $payment instanceof Invoice)
            && $this->platformPayouts->isSettledByPlatform($payment)) {
            throw ValidationException::withMessages([
                'payment_id' => [__('reconciliation.validation.settled_by_platform')],
            ]);
        }

        // P351.01 (ADR-0159, point 2) — reçu par le bailleur, il n'est jamais entré sur le compte de l'agence.
        if (! $lateFee && ($payment instanceof BookingPayment || $payment instanceof LeasePayment) && $payment->received_by_landlord) {
            throw ValidationException::withMessages([
                'payment_id' => [__('reconciliation.validation.received_by_landlord')],
            ]);
        }

        // Guard: currency match
        $paymentCurrency = $payment->currency instanceof \BackedEnum ? $payment->currency->value : $payment->currency;
        if ($line->currency !== $paymentCurrency) {
            throw ValidationException::withMessages([
                'currency' => [__('reconciliation.validation.currency_mismatch', [
                    'line' => $line->currency,
                    'payment' => $paymentCurrency,
                ])],
            ]);
        }

        // Guard: not already reconciled
        if ($this->lineOf($payment, $part) !== null) {
            throw ValidationException::withMessages([
                'payment' => [__('reconciliation.validation.already_reconciled')],
            ]);
        }

        // Guard: valid payment type
        if (! in_array(get_class($payment), self::ALLOWED_PAYMENT_TYPES, true)) {
            abort_code(422, 'payment.type_unknown');
        }

        $statusAtMatch = null;
        $line = DB::transaction(function () use ($line, $payment, $caller, &$statusAtMatch, $part) {
            $this->lockPayment($payment);

            // TCK-3198 (P258.08) — un paiement ignoré ne se rapproche plus. La pénalité payée seule, si :
            // ignorer porte sur l'échéance, pas sur sa seconde part.
            if ($part === null && ReconciliationIgnoredPayment::covers($payment)) {
                throw ValidationException::withMessages([
                    'payment_id' => [__('reconciliation.validation.payment_ignored')],
                ]);
            }

            // Lock the line to prevent concurrent updates. Use findOrFail: the
            // row may have been deleted between the initial fetch and the lock,
            // and the unguarded `find()` would then fatal on `$locked->...`.
            $locked = BankStatementLine::query()->lockForUpdate()->findOrFail($line->id);

            // Re-verify after lock — another concurrent caller may have already
            // confirmed or ignored this line.
            if (in_array($locked->match_status, [
                BankStatementLineMatchStatus::Confirmed,
                BankStatementLineMatchStatus::Ignored,
            ], true)) {
                throw ValidationException::withMessages([
                    'line' => [__('reconciliation.validation.already_reconciled')],
                ]);
            }

            if ($this->lineOf($payment, $part) !== null) {
                throw ValidationException::withMessages([
                    'payment' => [__('reconciliation.validation.already_reconciled')],
                ]);
            }

            $locked->update([
                'match_status' => BankStatementLineMatchStatus::Confirmed,
                'matched_payment_type' => get_class($payment),
                'matched_payment_id' => $payment->id,
                'matched_part' => $part,
                'confirmed_at' => now(),
                'confirmed_by' => $caller->id,
            ]);

            // TCK-828 — le journal lit le statut tel qu'il était à la confirmation, avant le règlement.
            $statusAtMatch = $payment->status instanceof \BackedEnum ? $payment->status->value : $payment->status;

            $this->attach($payment, $part, $locked);

            // TCK-1919 (P157.06, décision du porteur) — les autres lignes suggérées sur ce paiement
            // repassent `unmatched` : la ligne d'un relevé qui en chevauche un autre restait
            // « suggérée » sur un paiement rapproché ailleurs, et sa confirmation rendait 422.
            BankStatementLine::libererLesPropositionsSur($payment, $part);

            // TCK-1524 (P110.03, décision du porteur) — un crédit confirmé sur une facture envoyée
            // ou en retard vaut règlement : elle restait `sent`, relancée au jalon suivant, puis
            // annulable par avoir avec sa ligne toujours rapprochée.
            if ($part === null && $payment instanceof Invoice
                && in_array($payment->status, [InvoiceStatus::Sent, InvoiceStatus::Overdue], true)) {
                app(InvoiceService::class)->markPaid($payment, par: $caller);
            }

            return $locked;
        });

        $expected = match (true) {
            $doublon !== null => (float) $doublon['amount'],
            $lateFee => $payment->expectedLateFeeBankAmount(),
            default => $this->expectedAmount($payment),
        };
        activity('BankStatementLine')
            ->causedBy($caller)
            ->performedOn($line)
            ->withProperties([
                'payment_type' => get_class($payment),
                'payment_id' => $payment->id,
                'payment_part' => $part,
                'match_confidence' => $line->match_confidence,
                // TCK-828 (P25.07) — ce que la confirmation ne refuse pas, elle le laisse lire :
                // le statut de l'encaissement et l'écart entre la ligne et le montant attendu.
                'payment_status' => $statusAtMatch,
                'expected_amount' => $expected,
                'amount_gap' => round((float) $line->amount - $expected, 2),
            ])
            ->event('matched')
            ->log('matched');

        $this->events->dispatch(new BankStatementLineMatched($line));

        return $line;
    }

    /**
     * TCK-2674 — confirmer d'un geste des lignes PROPOSÉES par le matcher, TOUT OU RIEN : une
     * transaction, les paiements proposés puis les lignes verrouillés par identifiant, puis chacune confirmée par
     * {@see self::confirmMatch()} sur le paiement qu'elle propose — mêmes gardes, mêmes effets sur la
     * ligne, le paiement et les autres propositions, même journal (`matched`). Une ligne inconnue,
     * d'une autre agence, d'un relevé clos ou qui n'est plus `suggested` (y compris parce que la
     * confirmation d'une ligne précédente du lot l'a libérée) → 422
     * `reconciliation.batch_not_confirmable` ; un refus du geste unitaire annule aussi le lot entier.
     * Une ligne proposée sous {@see self::BATCH_MIN_CONFIDENCE} aussi (contre-vérification de f05a8d1a5,
     * r2) : le seuil de « Confirmer les N » n'était tenu que par le front. Le geste unitaire `match`,
     * choix lu ligne par ligne, n'a pas ce seuil.
     *
     * @param  list<int>  $lineIds
     * @return list<int> les lignes confirmées, dans l'ordre des identifiants
     */
    public function confirmSuggestedBatch(Agency $agency, array $lineIds, User $caller): array
    {
        $lineIds = array_values(array_unique(array_map('intval', $lineIds)));

        return DB::transaction(function () use ($agency, $lineIds, $caller): array {
            $payments = $this->lockProposedPayments($lineIds);
            $lines = BankStatementLine::query()->with('statement')
                ->whereKey($lineIds)->orderBy('id')->lockForUpdate()->get();

            $confirmable = fn (BankStatementLine $line): bool => $line->match_status === BankStatementLineMatchStatus::Suggested
                // Une proposition changée entre les deux verrous vise un paiement qu'on ne tient pas.
                && in_array([$line->matched_payment_type, (int) $line->matched_payment_id], $payments, true)
                && (int) $line->match_confidence >= self::BATCH_MIN_CONFIDENCE
                && (int) $line->statement?->agency_id === (int) $agency->id
                && in_array($line->statement?->status, ReconciliationOverviewService::OPEN_STATEMENT_STATUSES, true);

            abort_code_if(
                $lines->count() !== count($lineIds) || ! $lines->every($confirmable),
                422,
                'reconciliation.batch_not_confirmable',
            );

            $confirmed = [];
            foreach ($lines as $line) {
                // Relue : la confirmation d'une ligne précédente du lot a pu la libérer (TCK-1919 —
                // deux lignes qui proposent le même paiement), et elle n'a alors plus de paiement.
                $fresh = BankStatementLine::query()->with('statement')->findOrFail($line->id);
                $payment = $confirmable($fresh) ? $fresh->matchedPayment()->first() : null;
                abort_code_if($payment === null, 422, 'reconciliation.batch_not_confirmable');

                $this->confirmMatch($fresh, $payment, $caller, $fresh->matched_part);
                $confirmed[] = (int) $fresh->id;
            }

            return $confirmed;
        });
    }

    /** Le montant que la ligne devrait porter, colonne par colonne comme le matcher la compare. */
    private function expectedAmount(Model $payment): float
    {
        return match (true) {
            $payment instanceof LeasePayment => $payment->expectedBankAmount(),
            $payment instanceof Invoice => (float) $payment->total_amount,
            $payment instanceof Payout, $payment instanceof PlatformPayout => (float) $payment->net_amount,
            default => (float) $payment->amount,
        };
    }

    /**
     * Remove a match, freeing the payment for re-matching.
     */
    public function unmatch(BankStatementLine $line, User $caller): BankStatementLine
    {
        $statement = $line->statement;

        if ($statement->status->isClosed()) {
            throw ValidationException::withMessages([
                'statement' => [__('reconciliation.validation.statement_closed')],
            ]);
        }

        DB::transaction(function () use ($line) {
            $this->lockPaymentThenLine($line);
            $this->releasePayment($line);

            $line->update([
                'match_status' => BankStatementLineMatchStatus::Unmatched,
                'matched_payment_type' => null,
                'matched_payment_id' => null,
                'matched_part' => null,
                'match_confidence' => null,
                'confirmed_at' => null,
                'confirmed_by' => null,
            ]);
        });

        activity('BankStatementLine')
            ->causedBy($caller)
            ->performedOn($line)
            ->event('unmatched')
            ->log('unmatched');

        return $line->refresh();
    }

    /**
     * Mark a line as ignored. If confirmed, unmatch first.
     */
    public function ignore(BankStatementLine $line, User $caller): BankStatementLine
    {
        $statement = $line->statement;

        if ($statement->status->isClosed()) {
            throw ValidationException::withMessages([
                'statement' => [__('reconciliation.validation.statement_closed')],
            ]);
        }

        DB::transaction(function () use ($line) {
            $this->lockPaymentThenLine($line);
            // If confirmed, unmatch first to free the payment
            if ($line->match_status === BankStatementLineMatchStatus::Confirmed) {
                $this->releasePayment($line);
            }

            $line->update([
                'match_status' => BankStatementLineMatchStatus::Ignored,
                'matched_payment_type' => null,
                'matched_payment_id' => null,
                'matched_part' => null,
                'confirmed_at' => null,
                'confirmed_by' => null,
            ]);
        });

        activity('BankStatementLine')
            ->causedBy($caller)
            ->performedOn($line)
            ->event('ignored')
            ->log('ignored');

        return $line->refresh();
    }

    /**
     * Finalize (close) a bank statement.
     */
    public function finalize(BankStatement $statement, User $caller): BankStatement
    {
        if (! in_array($statement->status, [BankStatementStatus::ReadyForReview, BankStatementStatus::PartiallyReconciled], true)) {
            throw ValidationException::withMessages([
                'statement' => [__('reconciliation.validation.statement_closed')],
            ]);
        }

        $remaining = $statement->lines()
            ->whereIn('match_status', [
                BankStatementLineMatchStatus::Unmatched->value,
                BankStatementLineMatchStatus::Suggested->value,
            ])
            ->count();

        $newStatus = $remaining === 0
            ? BankStatementStatus::Reconciled
            : BankStatementStatus::PartiallyReconciled;

        $statement->update([
            'status' => $newStatus,
            'finalized_at' => now(),
            'finalized_by' => $caller->id,
        ]);

        activity('BankStatement')
            ->causedBy($caller)
            ->performedOn($statement)
            ->withProperties(['status' => $newStatus->value])
            ->event('finalized')
            ->log('finalized');

        $this->events->dispatch(new BankStatementFinalized($statement));

        return $statement->refresh();
    }

    /**
     * Libère le paiement d'une ligne confirmée : le rapprochement de la part que la ligne désigne
     * (TCK-2793 — la pénalité payée seule, ou le reste), jamais celui de l'autre part, et seulement si
     * c'est bien CETTE ligne qui le rapproche (TCK-3196).
     */
    private function releasePayment(BankStatementLine $line): void
    {
        $payment = $line->matchedPayment;
        if ($payment === null) {
            return;
        }

        if ($this->lineOf($payment, $line->matched_part) === (int) $line->id) {
            $this->attach($payment, $line->matched_part, null);
        }
    }

    /** La ligne qui rapproche déjà cette part du paiement. */
    private function lineOf(Model $payment, ?string $part): ?int
    {
        $id = match (true) {
            DoublonsARapprocher::indice($part) !== null => DoublonsARapprocher::entree($payment, $part)['bank_statement_line_id'] ?? null,
            $part === LeasePayment::PART_LATE_FEE => $payment->getAttribute('late_fee_bank_statement_line_id'),
            default => $payment->getAttribute('bank_statement_line_id'),
        };

        return $id !== null ? (int) $id : null;
    }

    /** Pose le rapprochement de cette part, ou l'efface (`null`), sans toucher aux autres. */
    private function attach(Model $payment, ?string $part, ?BankStatementLine $line): void
    {
        if (DoublonsARapprocher::indice($part) !== null) {
            DoublonsARapprocher::poser($payment, $part, $line);

            return;
        }
        $prefix = $part === LeasePayment::PART_LATE_FEE ? 'late_fee_' : '';
        $payment->update([$prefix.'bank_reconciled_at' => $line?->posted_at, $prefix.'bank_statement_line_id' => $line?->id]);
    }

    /** Verrouille le paiement et le relit : l'instance de l'appelant a pu vieillir. */
    private function lockPayment(Model $payment): void
    {
        $payment->newQueryWithoutScopes()->whereKey($payment->getKey())->lockForUpdate()->firstOrFail([$payment->getKeyName()]);
        $payment->refresh();
    }

    /**
     * Les paiements que ces lignes proposent, verrouillés par (type, identifiant).
     *
     * @param  list<int>  $lineIds
     * @return list<array{0: class-string<Model>, 1: int}>
     */
    private function lockProposedPayments(array $lineIds): array
    {
        $payments = BankStatementLine::query()
            ->whereKey($lineIds)
            ->whereNotNull('matched_payment_id')
            ->whereIn('matched_payment_type', self::ALLOWED_PAYMENT_TYPES)
            ->distinct()
            ->orderBy('matched_payment_type')->orderBy('matched_payment_id')
            ->toBase()
            ->get(['matched_payment_type', 'matched_payment_id'])
            ->map(fn ($row): array => [$row->matched_payment_type, (int) $row->matched_payment_id])
            ->all();
        foreach ($payments as [$type, $id]) {
            $type::query()->whereKey($id)->lockForUpdate()->first(['id']);
        }

        return $payments;
    }

    /**
     * Verrouille le paiement que la ligne désigne, puis la ligne, et la relit. Si elle en désigne un autre
     * entre les deux, le geste est refusé : son paiement n'est pas tenu.
     */
    private function lockPaymentThenLine(BankStatementLine $line): void
    {
        $line->refresh();
        $seen = [$line->matched_payment_type, $line->matched_payment_id];
        if ($line->matchedPayment !== null) {
            $this->lockPayment($line->matchedPayment);
        }

        BankStatementLine::query()->whereKey($line->id)->lockForUpdate()->firstOrFail(['id']);
        $line->refresh();
        if ([$line->matched_payment_type, $line->matched_payment_id] !== $seen) {
            throw ValidationException::withMessages([
                'line' => [__('reconciliation.validation.already_reconciled')],
            ]);
        }
    }

    private function resolvePaymentAgencyId(Model $payment): ?int
    {
        if ($payment instanceof Invoice) {
            return $payment->agency_id;
        }

        if ($payment instanceof LeasePayment) {
            return $payment->lease?->agency_id;
        }

        if ($payment instanceof BookingPayment) {
            // TCK-1417 (P141.04) — l'agence de la réservation, celle du matcher et de la clôture.
            return $payment->booking?->agency_id;
        }

        if ($payment instanceof Payout || $payment instanceof PlatformPayout) {
            return $payment->agency_id;
        }

        return null;
    }
}
