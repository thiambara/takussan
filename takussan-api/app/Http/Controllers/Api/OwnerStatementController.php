<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\OwnerStatementRequest;
use App\Models\Agency;
use App\Models\User;
use App\Services\Documents\ArchiveDuCoffre;
use App\Services\Payout\OwnerStatementSnapshots;
use App\Services\Pdf\DocumentPdfService;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * TCK-594 (ADR-0039 §3) — le relevé de gérance : JSON, PDF, CSV. Les trois lisent le même calcul.
 *
 * TCK-2321 (P177.05 ; ADR-0039, amendement du 2026-10-25) — un mois dont le relevé a été envoyé est
 * servi depuis son instantané, avec le rectificatif de ce qui a été écrit depuis
 * ({@see OwnerStatementSnapshots::served()}).
 */
class OwnerStatementController extends Controller
{
    public function __construct(
        private readonly OwnerStatementSnapshots $statements,
        private readonly DocumentPdfService $pdf,
    ) {}

    public function index(OwnerStatementRequest $request): JsonResponse
    {
        return $this->json(['data' => $this->statementOf($request)]);
    }

    public function pdf(OwnerStatementRequest $request): Response
    {
        return $this->renderPdf($request->agency(), $request->landlord(), $request->string('period')->toString());
    }

    /**
     * TCK-2770 — le rendu du relevé, après l'autorisation (`viewOwnerStatement`) : servi par
     * {@see self::pdf()} et repris tel quel par l'archive du coffre
     * ({@see ArchiveDuCoffre}), qui a jugé l'entrée par la même règle.
     */
    public function renderPdf(Agency $agency, User $landlord, string $period): Response
    {
        $statement = $this->statements->served($agency, $landlord, $period);
        $title = __($statement['annual'] ? 'money_out.statement.annual_title' : 'money_out.statement.title');

        return $this->pdf->stream('pdf.statements.owner', [
            'title' => $title.' '.$statement['period'],
            'document_label' => $title,
            'agency' => $agency,
            'statement' => $statement,
        ], sprintf('releve-%s-%d.pdf', $statement['period'], $statement['landlord']['id']));
    }

    public function csv(OwnerStatementRequest $request): StreamedResponse
    {
        $statement = $this->statementOf($request);
        $name = sprintf('releve-%s-%d.csv', $statement['period'], $statement['landlord']['id']);

        return response()->streamDownload(function () use ($statement): void {
            $out = fopen('php://output', 'w');
            fputcsv($out, ['type', 'reference', 'property_id', 'paid_at', 'amount', 'commission'], ';');
            foreach (['lease_payments', 'booking_payments', 'late_fees', 'lease_invoices'] as $set) {
                // Un relevé envoyé avant P355.01 n'a pas cet ensemble de lignes.
                foreach ($statement['lines'][$set] ?? [] as $line) {
                    fputcsv($out, [self::typeCsv($set, $line, $statement), $line['reference_number'], $line['property_id'], $line['paid_at'], $line['amount'], $line['commission']], ';');
                }
            }
            foreach ($statement['lines']['service_provider_bills'] as $line) {
                fputcsv($out, [self::typeCsv('service_provider_bills', $line, $statement), $line['reference_number'], $line['property_id'], '', -$line['amount'], ''], ';');
            }
            // TCK-4010 (P346.03) — la reprise, au remboursement et à la commission rendue, tous deux en négatif : la
            // somme des montants moins les commissions fait le net de `totals`.
            foreach ($statement['lines']['clawbacks'] ?? [] as $line) {
                // P351.01 (ADR-0159) — rien n'a été remboursé : la commission d'une somme reçue par le bailleur, seule.
                fputcsv($out, isset($line['part'])
                    ? [self::typeCsv('landlord_commission', $line, $statement), '', '', $line['refunded_at'], 0, -$line['amount']]
                    : [self::typeCsv('clawbacks', $line, $statement), '', '', $line['refunded_at'], -$line['refund_amount'], -$line['commission']], ';');
            }
            foreach ($statement['lines']['credits'] ?? [] as $line) {
                fputcsv($out, [self::typeCsv('credits', $line, $statement), $line['reference_number'], '', $line['credited_at'], $line['amount'], 0], ';');
            }
            // Hors du total, comme `payouts` : l'agence ne détient pas cet argent.
            foreach ($statement['lines']['received_by_landlord'] ?? [] as $line) {
                fputcsv($out, [self::typeCsv('received_by_landlord', $line, $statement), $line['reference_number'], $line['property_id'], $line['paid_at'], $line['amount'], ''], ';');
            }
            foreach ($statement['payouts'] as $payout) {
                fputcsv($out, [self::typeCsv('payouts', $payout, $statement), $payout['reference_number'], '', $payout['processed_at'], $payout['net_amount'], ''], ';');
            }
            fputcsv($out, ['totals', '', '', '', $statement['totals']['net'], $statement['totals']['commission']], ';');
            // P177.06 (TCK-1785) — le total versé et l'heure du rendu : deux exports d'un même mois
            // pris à des dates différentes se distinguent.
            fputcsv($out, ['paid_out', '', '', '', $statement['totals']['paid_out'], ''], ';');
            fputcsv($out, ['generated_at', '', '', $this->instant(now()), '', ''], ';');
            // P268.01 — un montant d'une autre devise que celle de l'agence porte sa devise dans son type
            // (`totals:EUR`), les colonnes ne changent pas.
            foreach ($statement['other_currencies'] ?? [] as $other) {
                fputcsv($out, ["totals:{$other['currency']}", '', '', '', $other['net'], $other['commission']], ';');
                fputcsv($out, ["paid_out:{$other['currency']}", '', '', '', $other['paid_out'], ''], ';');
            }
            // TCK-2321 (P177.05) — le relevé envoyé, et ce qui a été écrit depuis : les lignes
            // apparues ou disparues, puis l'écart du net et de la commission.
            if ($statement['snapshot'] !== null) {
                fputcsv($out, ['sent_at', '', '', $statement['snapshot']['sent_at'], '', ''], ';');
            }
            if ($statement['rectification'] !== null) {
                foreach (['added', 'removed'] as $side) {
                    foreach ($statement['rectification']['lines'][$side] as $set => $lines) {
                        foreach ($lines as $line) {
                            fputcsv($out, [self::typeCsv("rectification_{$side}:{$set}", $line, $statement), $line['reference_number'] ?? '', $line['property_id'] ?? '', $line['paid_at'] ?? $line['refunded_at'] ?? $line['credited_at'] ?? '', $line['amount'] ?? '', $line['commission'] ?? ''], ';');
                        }
                    }
                }
                fputcsv($out, ['rectification_net', '', '', $statement['rectification']['as_of'], $statement['rectification']['delta']['net'] ?? 0, $statement['rectification']['delta']['commission'] ?? 0], ';');
                foreach ($statement['rectification']['delta_other_currencies'] ?? [] as $other) {
                    fputcsv($out, ["rectification_net:{$other['currency']}", '', '', $statement['rectification']['as_of'], $other['net'] ?? 0, $other['commission'] ?? 0], ';');
                }
            }
            fclose($out);
        }, $name, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /**
     * Le type d'une ligne du CSV, suivi de sa devise quand elle n'est pas celle du relevé (P268.01).
     *
     * @param  array<string, mixed>  $line
     * @param  array<string, mixed>  $statement
     */
    private static function typeCsv(string $type, array $line, array $statement): string
    {
        $currency = $line['currency'] ?? $statement['currency'];

        return $currency === $statement['currency'] ? $type : "{$type}:{$currency}";
    }

    /** @return array<string, mixed> */
    private function statementOf(OwnerStatementRequest $request): array
    {
        return $this->statements->served($request->agency(), $request->landlord(), $request->string('period')->toString());
    }
}
