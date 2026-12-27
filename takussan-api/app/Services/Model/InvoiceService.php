<?php

namespace App\Services\Model;

use App\Models\Agency;
use App\Models\BankStatementLine;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Currency;
use App\Models\Enums\InvoiceKind;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\User;
use App\Services\Invoice\AvisDeLIndemniteReglee;
use App\Services\Invoice\GestesDeLaFacture;
use App\Services\Invoice\InvoiceNumberAllocator;
use App\Services\Invoice\OverdueReminderService;
use App\Services\Maintenance\CurrencyUnit;
use App\Services\Payments\EncaissementSaisi;
use App\Services\Payments\PaymentGatewayService;
use App\Services\Payout\FacturesDuBailleur;
use Illuminate\Support\Facades\DB;

class InvoiceService
{
    public function __construct(private readonly InvoiceNumberAllocator $numbers) {}

    /** TCK-2156 (P200.03) — les statuts d'objet sur lesquels une facture ne se crée pas. */
    private const UNBILLABLE_BOOKING_STATUSES = [BookingStatus::Cancelled, BookingStatus::Rejected, BookingStatus::Expired];

    private const UNBILLABLE_LEASE_STATUSES = [LeaseStatus::Draft, LeaseStatus::PendingSignature];

    /**
     * Allow-list of invoiceable types accepted by the API.
     *
     * @var array<string,class-string>
     */
    protected const ALLOWED_INVOICEABLE_TYPES = [
        'lease' => Lease::class,
        'booking' => Booking::class,
    ];

    /**
     * @param  array<string,mixed>  $data
     */
    public function create(User $user, Customer $customer, array $data): Invoice
    {
        // TCK-528 — « client ajouté par lui » ne vaut plus que pour un client SANS agence : un client
        // rattaché à une autre agence que celle de l'émetteur était facturé au nom de celle-ci.
        $canIssue = $user->agitEnConsole()
            // TCK-587 — le PERSONNEL de l'agence du client (ADR-0031), plus tout membre.
            || ($customer->agency_id !== null && $user->staffAgencyId() === (int) $customer->agency_id)
            || ($customer->added_by_id === $user->id && $customer->agency_id === null);
        // TCK-3474 (P290.02) — la facture imprime nom, téléphone et e-mail du client : l'émetteur lit sa fiche, ou
        // facture un bail ou une réservation de ce client qu'il lit.
        abort_unless($canIssue && ($user->can('view', $customer) || $this->citeUnObjetLisibleDe($user, $customer, $data)), 403);

        $agencyId = $user->agency_id;

        // TCK-738 (P04.09) — sans devise, celle de l'agence de l'émetteur, à défaut XOF (repli
        // plus bas). Une devise explicite gagne.
        $data['currency'] ??= $agencyId !== null
            ? Agency::query()->find($agencyId)?->currency?->value
            : null;

        [$invoiceableType, $invoiceableId] = $this->resolveInvoiceableTarget(
            $data['invoiceable_type'] ?? null,
            $data['invoiceable_id'] ?? null,
            $agencyId,
            (int) $customer->id,
        );

        // TCK-594 (ADR-0039 §7) — sans taux, celui de l'agence, à défaut 0. Un taux explicite —
        // `0` compris — gagne.
        $currency = $data['currency'] ?? 'XOF';
        // P133.02 (TCK-1377) — avec des lignes, le sous-total se recompte depuis elles, et elles
        // s'impriment (`metadata.lines`, lues par `Invoice::lines()`).
        $lines = isset($data['items']) ? $this->priceLines($data['items'], $currency) : null;
        // TCK-1922 (P170.05, décision du porteur) — sans lignes, le sous-total saisi s'arrondit à
        // l'unité de la devise, comme chaque ligne.
        $subtotal = $lines !== null
            ? (float) $lines['subtotal']
            : Currency::roundAmount((float) $data['subtotal'], $currency);
        $taxRate = isset($data['tax_rate'])
            ? (float) $data['tax_rate']
            : (float) ($agencyId !== null ? Agency::query()->whereKey($agencyId)->value('default_tax_rate') ?? 0 : 0);
        // TCK-736 (P04.08) — la TVA s'arrondit à l'unité de la devise de la facture.
        $taxAmount = Currency::roundAmount($subtotal * $taxRate / 100, $currency);
        $total = $subtotal + $taxAmount;

        return Invoice::create([
            'customer_id' => $customer->id,
            'invoiceable_type' => $invoiceableType,
            'invoiceable_id' => $invoiceableId,
            'issued_by_id' => $user->id,
            'agency_id' => $agencyId,
            'reference_number' => ReferenceNumberGenerator::invoice(),
            'status' => InvoiceStatus::Draft->value,
            'issue_date' => $data['issue_date'],
            'due_date' => $data['due_date'] ?? null,
            'subtotal' => $subtotal,
            'tax_rate' => $taxRate,
            'tax_amount' => $taxAmount,
            'total_amount' => $total,
            'currency' => $currency,
            'notes' => $data['notes'] ?? null,
            'metadata' => $lines !== null ? ['lines' => $lines['lines']] : null,
        ]);
    }

    /**
     * P133.02 (TCK-1377) — chaque ligne arrondie à l'unité de la devise, puis leur somme, comme
     * `MaintenanceQuoteWorkflow::priceLines`. La quantité garde ses seules décimales utiles
     * (`1`, `1.5`) : c'est elle que le PDF imprime.
     *
     * @param  list<array{description: string, quantity: int|float|string, unit_price: int|float|string}>  $items
     * @return array{lines: list<array{label: string, qty: string, unit_price: string, total: string}>, subtotal: string}
     */
    private function priceLines(array $items, string $currency): array
    {
        $scale = Currency::tryFrom($currency)?->decimalPlaces() ?? 2;
        $lines = [];
        $subtotal = '0.00';

        foreach ($items as $item) {
            $quantity = bcadd((string) $item['quantity'], '0', 2);
            $unitPrice = bcadd((string) $item['unit_price'], '0', 2);
            $total = CurrencyUnit::round(bcmul($quantity, $unitPrice, 4), $scale);

            $lines[] = [
                'label' => (string) $item['description'],
                'qty' => rtrim(rtrim($quantity, '0'), '.'),
                'unit_price' => $unitPrice,
                'total' => $total,
            ];
            $subtotal = bcadd($subtotal, $total, 2);
        }

        // Le sous-total et la TVA tiennent dans `decimal(14,2)` : au-delà, PostgreSQL lève une 500.
        abort_code_if(bccomp($subtotal, CurrencyUnit::MAX_COLUMN, 2) === 1, 422, 'invoice.amount_too_large');

        return ['lines' => $lines, 'subtotal' => $subtotal];
    }

    /**
     * TCK-3625 (P299.08) — une échéance passée refuse l'envoi : la relance compte les jours depuis elle, et partait le
     * lendemain de l'émission. `$dueDate`, une nouvelle échéance, remplace celle du brouillon.
     */
    public function send(Invoice $invoice, ?string $dueDate = null): Invoice
    {
        // TCK-594 (ADR-0039 §7) — l'émission attribue le numéro, dans la même transaction.
        DB::transaction(function () use ($invoice, $dueDate): void {
            $locked = $this->locked($invoice);
            abort_code_unless(
                GestesDeLaFacture::envoyable($locked),
                422,
                'invoice.not_draft_send'
            );
            if ($dueDate !== null) {
                $locked->due_date = $dueDate;
            }
            abort_code_if($locked->due_date !== null && $locked->due_date->lt(today()), 422, 'invoice.due_date_passed');

            $locked->update(['status' => InvoiceStatus::Sent]);
            $this->numbers->allocate($locked);
        });

        return $invoice->refresh();
    }

    /**
     * @param  array{paid_at?: \DateTimeInterface|string|null, payment_method?: ?string}  $reglement  P349.05 — ce que l'agence a saisi
     * @param  User|null  $par  P355.01 — qui la note payée : l'avis de l'indemnité de départ ne lui revient pas
     */
    public function markPaid(Invoice $invoice, array $reglement = [], ?User $par = null): Invoice
    {
        // TCK-594 (ADR-0039 §7) — payer un brouillon vaut émission : il reçoit son numéro.
        DB::transaction(function () use ($invoice, $reglement, $par): void {
            $locked = $this->locked($invoice);
            abort_code_unless(
                GestesDeLaFacture::encaissable($locked),
                422,
                'invoice.cannot_mark_paid'
            );

            // TCK-593 (passe 2, N4) — un règlement manuel le dit : un checkout payé ensuite reste un
            // double encaissement, pas le règlement de la facture.
            app(PaymentGatewayService::class)->markManualSettlement($locked);
            // TCK-3750 (P320.05) — la date du règlement, celle du geste, posée une seule fois.
            $locked->update([
                'status' => InvoiceStatus::Paid,
                'paid_at' => $reglement['paid_at'] ?? $locked->paid_at ?? now(),
                ...(! empty($reglement['payment_method']) ? ['payment_method' => $reglement['payment_method']] : []),
            ]);
            $this->numbers->allocate($locked);
            DB::afterCommit(fn () => rescue(fn () => app(AvisDeLIndemniteReglee::class)->envoyer($locked, $par)));
        });

        return $invoice->refresh();
    }

    /**
     * P349.05 (ADR-0158, point 6) — une facture notée payée par erreur se remet à payer et garde son numéro : elle était
     * juste, son règlement ne l'était pas. Un brouillon que ce règlement avait émis reste une facture émise. Aucun avis :
     * la marquer payée n'en avait envoyé aucun.
     */
    public function reopen(Invoice $invoice, User $par, string $motif): Invoice
    {
        DB::transaction(function () use ($invoice, $par, $motif): void {
            $locked = $this->locked($invoice);
            abort_code_unless(GestesDeLaFacture::payeeSansAvoir($locked), 422, 'invoice.cannot_reopen');
            abort_code_unless(EncaissementSaisi::aLaMain($locked), 422, 'invoice.reopen_settled_online');
            abort_code_if($locked->bank_reconciled_at !== null, 422, 'invoice.reopen_reconciled');
            abort_code_if($locked->landlord_payout_id !== null, 422, 'invoice.reopen_paid_out'); // P355.01

            $perdu = [
                'amount' => (float) $locked->total_amount,
                'currency' => $locked->currency?->value,
                'paid_at' => $locked->paid_at?->toIso8601String(),
                'payment_method' => $locked->payment_method instanceof \BackedEnum ? $locked->payment_method->value : $locked->payment_method,
                'recorded_by_id' => EncaissementSaisi::auteurId($locked),
            ];

            if ($locked->landlord_share === FacturesDuBailleur::INDEMNITE) {
                DB::afterCommit(fn () => rescue(fn () => app(AvisDeLIndemniteReglee::class)->dementir($locked, $perdu['amount'], $perdu['paid_at'], $par)));
            }
            $locked->remiseAPayer = true;
            $locked->update([
                // `overdue` est l'état d'une facture déjà relancée ({@see OverdueReminderService}) ; sinon son retard se lit de sa date.
                'status' => $locked->last_reminder_sent_at !== null && $locked->due_date?->lt(today()) ? InvoiceStatus::Overdue : InvoiceStatus::Sent,
                'paid_at' => null,
                'payment_method' => null,
                'metadata' => EncaissementSaisi::metadonneesSansReglement($locked),
            ]);
            BankStatementLine::libererLesPropositionsSur($locked);
            EncaissementSaisi::neLIgnorePlus($locked);

            activity('Invoice')
                ->causedBy($par)
                ->performedOn($locked)
                ->withProperties(['reason' => $motif] + $perdu)
                ->event('invoice_reopened')
                ->log('invoice_reopened');
        });

        return $invoice->refresh();
    }

    /** @param  bool  $duPreavis  P355.02 — l'indemnité s'éteint avec le préavis, ou l'agence y renonce : le geste vient du bail. */
    public function cancel(Invoice $invoice, ?User $actor = null, bool $duPreavis = false): Invoice
    {
        // TCK-594 (ADR-0039 §7) — une facture ÉMISE ne s'annule que par un avoir du même montant,
        // créé dans la même transaction ; un brouillon reste un simple changement de statut.
        DB::transaction(function () use ($invoice, $actor, $duPreavis): void {
            $locked = $this->locked($invoice);
            abort_code_unless(
                GestesDeLaFacture::annulable($locked),
                422,
                'invoice.cannot_cancel'
            );
            abort_code_if(! $duPreavis && GestesDeLaFacture::tientUnPreavis($locked), 422, 'invoice.exit_penalty_in_notice');

            $issued = in_array($locked->status, [InvoiceStatus::Sent, InvoiceStatus::Overdue], true);
            $locked->update(['status' => InvoiceStatus::Cancelled]);
            // TCK-3461 (P281.06) — la ligne de relevé proposée sur elle redevient libre : sa validation rendait 422.
            BankStatementLine::libererLesPropositionsSur($locked);

            if ($issued && $locked->kind !== InvoiceKind::CreditNote) {
                $this->numbers->allocate($this->creditNoteFor($locked, $actor));
            }
        });

        return $invoice->refresh();
    }

    /**
     * TCK-3748 (P320.04) — l'avoir d'une facture payée que le fournisseur a entièrement remboursée, par un
     * geste et jamais d'office. La facture reste `paid` : son règlement a eu lieu, l'avoir l'annule.
     */
    public function credit(Invoice $invoice, ?User $actor = null): Invoice
    {
        DB::transaction(function () use ($invoice, $actor): void {
            $locked = $this->locked($invoice);
            abort_code_unless(GestesDeLaFacture::creditable($locked), 422, 'invoice.cannot_credit');
            $this->numbers->allocate($this->creditNoteFor($locked, $actor));
        });

        return $invoice->refresh();
    }

    /**
     * VERIF-594 m-5 — chaque geste juge le statut sur la ligne VERROUILLÉE, jamais sur le modèle de
     * l'appelant : deux `send` concurrents d'un même brouillon passaient tous deux le contrôle (41
     * émissions pour 40 factures), deux `cancel` d'une facture émise auraient créé deux avoirs. Le
     * verrou de la facture précède celui de la ligne agence (`InvoiceNumberAllocator`).
     */
    private function locked(Invoice $invoice): Invoice
    {
        return Invoice::query()->whereKey($invoice->getKey())->lockForUpdate()->firstOrFail();
    }

    /**
     * L'avoir reprend les montants de l'originale. Son statut est `void` : il n'appelle aucun
     * paiement (ni relance, ni encours), et il ne compte pas comme encaissé.
     *
     * P231.04 (TCK-2316) — il reprend aussi ses lignes et sa désignation, que la numérotation fige
     * ensuite dans `issued.designation` comme pour une facture : sans elles, il s'imprimait sur une
     * ligne unique « Prestation ». Les notes de l'originale ne le suivent pas.
     */
    private function creditNoteFor(Invoice $invoice, ?User $actor): Invoice
    {
        $metadata = array_intersect_key(
            is_array($invoice->metadata) ? $invoice->metadata : [],
            array_flip(['lines', 'designation'])
        );

        return Invoice::query()->create([
            'kind' => InvoiceKind::CreditNote->value,
            'credited_invoice_id' => $invoice->id,
            'customer_id' => $invoice->customer_id,
            'invoiceable_type' => $invoice->invoiceable_type,
            'invoiceable_id' => $invoice->invoiceable_id,
            'issued_by_id' => $actor?->id ?? $invoice->issued_by_id,
            'agency_id' => $invoice->agency_id,
            'reference_number' => ReferenceNumberGenerator::invoice(),
            'status' => InvoiceStatus::Void->value,
            'issue_date' => now()->toDateString(),
            'due_date' => null,
            'subtotal' => $invoice->subtotal,
            'tax_rate' => $invoice->tax_rate,
            'tax_amount' => $invoice->tax_amount,
            'total_amount' => $invoice->total_amount,
            'currency' => $invoice->currency,
            'metadata' => $metadata !== [] ? $metadata : null,
        ]);
    }

    /**
     * L'objet facturé est-il un bail ou une réservation DE CE CLIENT, que l'émetteur lit ? Le reste (type inconnu,
     * objet introuvable, d'un autre client) n'ouvre rien : le refus ne dit pas lequel.
     *
     * @param  array<string,mixed>  $data
     */
    private function citeUnObjetLisibleDe(User $user, Customer $customer, array $data): bool
    {
        $fqcn = empty($data['invoiceable_type']) ? null : $this->resolveInvoiceableType($data['invoiceable_type']);
        $objet = $fqcn === null ? null : $fqcn::query()->find($data['invoiceable_id'] ?? null);

        return $objet !== null
            && $this->destinataireDe($objet) === (int) $customer->id
            && $user->can('view', $objet);
    }

    /** Le client de la réservation, ou le locataire du bail. */
    private function destinataireDe(Lease|Booking $objet): ?int
    {
        $id = $objet instanceof Lease ? $objet->tenant_id : $objet->customer_id;

        return $id !== null ? (int) $id : null;
    }

    /**
     * @return array{0:?string,1:?int}
     */
    protected function resolveInvoiceableTarget(?string $typeAlias, ?int $id, ?int $agencyId = null, ?int $customerId = null): array
    {
        if (empty($typeAlias)) {
            return [null, null];
        }

        $fqcn = $this->resolveInvoiceableType($typeAlias);
        abort_code_if($fqcn === null, 422, 'invoice.unsupported_target');

        $target = $fqcn::query()->whereKey($id)->first(['id', 'agency_id', 'status', $fqcn === Lease::class ? 'tenant_id' : 'customer_id']);
        abort_code_if($target === null, 404, 'invoice.target_not_found');

        // TCK-594 (AC22) — un bail ou une réservation d'une AUTRE agence ne se facture pas au nom de
        // celle-ci.
        abort_code_unless(
            $target->agency_id !== null && (int) $target->agency_id === (int) $agencyId,
            422,
            'invoice.foreign_target'
        );

        // TCK-2156 (P200.03, décision du porteur du 2026-10-24) — une réservation close ou un bail
        // pas encore signé ne se facturent pas. Un bail actif, terminé ou résilié et une
        // réservation `pending`, `confirmed` ou `completed` restent facturables.
        abort_code_if(
            in_array($target->status, $fqcn === Lease::class ? self::UNBILLABLE_LEASE_STATUSES : self::UNBILLABLE_BOOKING_STATUSES, true),
            422,
            'invoice.target_not_billable'
        );

        // TCK-2156 (P200.04, décision du porteur du 2026-10-24) — le destinataire est le client de la
        // réservation ou le locataire du bail.
        abort_code_unless(
            $customerId !== null && $this->destinataireDe($target) === $customerId,
            422,
            'invoice.recipient_mismatch'
        );

        return [$fqcn, $id];
    }

    protected function resolveInvoiceableType(string $type): ?string
    {
        $type = strtolower($type);
        if (isset(self::ALLOWED_INVOICEABLE_TYPES[$type])) {
            return self::ALLOWED_INVOICEABLE_TYPES[$type];
        }

        foreach (self::ALLOWED_INVOICEABLE_TYPES as $fqcn) {
            if (strtolower($fqcn) === $type) {
                return $fqcn;
            }
        }

        return null;
    }
}
