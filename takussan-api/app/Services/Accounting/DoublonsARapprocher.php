<?php

namespace App\Services\Accounting;

use App\Models\BankStatementLine;
use App\Models\BookingPayment;
use App\Models\Invoice;
use App\Models\LeasePayment;
use App\Services\Payments\DuplicatePayments;
use App\Support\CaseInsensitive;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

/**
 * P352.03 (ADR-0159, point 10) — un doublon est un crédit à part : une transaction ENTIÈRE payée deux fois et encaissée par
 * l'intégration de l'agence arrive sur son compte à son montant et à sa date. La ligne de relevé la désigne par `matched_part`
 * (`duplicate:<indice de l'entrée>`), et l'entrée porte son propre rapprochement (`bank_reconciled_at`, `bank_statement_line_id`).
 * Rapproché, le doublon reste à rembourser ; déjà rendu, son crédit est quand même arrivé : il reste un candidat.
 */
final class DoublonsARapprocher
{
    private const PREFIXE = 'duplicate:';

    /** Les pièces qui portent des doublons, et leur nom dans l'API. */
    public const TYPES = [
        'lease_payment_duplicate' => LeasePayment::class,
        'booking_payment_duplicate' => BookingPayment::class,
        'invoice_duplicate' => Invoice::class,
    ];

    public static function part(int $indice): string
    {
        return self::PREFIXE.$indice;
    }

    /** L'indice de l'entrée que désigne cette part ; `null` si elle ne désigne pas un doublon. */
    public static function indice(?string $part): ?int
    {
        return $part !== null && preg_match('/^'.self::PREFIXE.'(\d{1,6})$/', $part, $m) === 1 ? (int) $m[1] : null;
    }

    /** @return array<string,mixed>|null l'entrée que désigne cette part sur ce payable */
    public static function entree(?Model $payment, ?string $part): ?array
    {
        $indice = self::indice($part);

        return $payment !== null && $indice !== null ? DuplicatePayments::entree($payment->getAttribute('metadata'), $indice) : null;
    }

    /** Ce doublon a-t-il son propre crédit sur le relevé de l'agence ? */
    public static function rapprochable(array $entree): bool
    {
        return DuplicatePayments::estEntier($entree) && ! DuplicatePayments::encaisseParLaPlateforme($entree) && is_numeric($entree['amount'] ?? null);
    }

    /** Pose, ou efface (`null`), le rapprochement de l'entrée. L'appelant tient le verrou du payable. */
    public static function poser(Model $payment, string $part, ?BankStatementLine $line): void
    {
        $metadata = $payment->getAttribute('metadata');
        $indice = (int) self::indice($part);
        $metadata['gateway_duplicate_payment'][$indice]['bank_reconciled_at'] = $line?->posted_at->toDateString();
        $metadata['gateway_duplicate_payment'][$indice]['bank_statement_line_id'] = $line?->id;
        $payment->forceFill(['metadata' => $metadata])->save();
    }

    /** L'état que lit l'écran : le statut du payable ne dit rien de cette somme. */
    public static function statut(?array $entree): ?string
    {
        return $entree === null ? null : (isset($entree['refunded_at']) ? 'refunded' : 'to_refund');
    }

    /**
     * Les doublons de l'agence qui attendent leur crédit, au montant `$amount` à `$tolerance` près. Chaque ligne est le payable, avec
     * `doublon_indice`.
     *
     * @param  class-string<LeasePayment|BookingPayment|Invoice>  $class
     * @return Collection<int, LeasePayment|BookingPayment|Invoice>
     */
    public static function chercher(string $class, int $agencyId, ?string $currency, ?float $amount, float $tolerance, ?CarbonInterface $from = null, ?CarbonInterface $to = null, string $texte = '', ?int $limit = null): Collection
    {
        $query = $class::query();
        $table = $query->getModel()->getTable();
        $entrees = "{$table}.metadata->'gateway_duplicate_payment'";

        return $query
            ->crossJoin(DB::raw("LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof({$entrees}) = 'array' THEN {$entrees} ELSE '[]'::jsonb END) WITH ORDINALITY AS doublon(v, n)"))
            ->select("{$table}.*")->selectRaw('doublon.n - 1 AS doublon_indice')
            ->when($class === Invoice::class,
                fn (Builder $q) => $q->where("{$table}.agency_id", $agencyId),
                fn (Builder $q) => $q->whereHas($class === LeasePayment::class ? 'lease' : 'booking', fn (Builder $piece) => $piece->where('agency_id', $agencyId)))
            // TCK-4104 — le prédicat de l'index partiel `*_duplicate_idx` : presque aucun paiement ne porte de doublon.
            ->whereRaw("{$entrees} IS NOT NULL")
            // La règle de {@see self::rapprochable()}, en SQL.
            ->whereRaw("(doublon.v->>'by_platform') IS DISTINCT FROM 'true'")
            ->whereRaw("((doublon.v->>'kind') IS NULL OR (doublon.v->>'whole') = 'true')")
            ->whereRaw("(doublon.v->>'bank_statement_line_id') IS NULL")
            ->whereRaw("jsonb_typeof(doublon.v->'amount') = 'number'")
            ->when($currency !== null, fn (Builder $q) => $q->where("{$table}.currency", strtoupper((string) $currency)))
            ->when($amount !== null, fn (Builder $q) => $q->whereRaw("ABS((CASE WHEN jsonb_typeof(doublon.v->'amount') = 'number' THEN (doublon.v->>'amount')::numeric END) - ?) < ?", [$amount, $tolerance]))
            ->when($from !== null && $to !== null, fn (Builder $q) => $q->whereRaw("(doublon.v->>'at')::timestamptz BETWEEN ? AND ?", [$from, $to]))
            ->when($texte !== '', fn (Builder $q) => $q->where(fn (Builder $w) => $w
                ->whereRaw(CaseInsensitive::sql("{$table}.reference_number").' like ?', [CaseInsensitive::contient($texte)])
                ->orWhereRaw(CaseInsensitive::sqlCleJson('doublon.v', 'transaction_id').' like ?', [CaseInsensitive::contient($texte)])))
            ->with($class === Invoice::class ? 'customer' : 'payer')
            ->orderBy("{$table}.id")->orderBy('doublon.n')
            ->when($limit !== null, fn (Builder $q) => $q->limit((int) $limit))
            ->get();
    }
}
