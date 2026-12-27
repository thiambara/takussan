<?php

namespace App\Services\Lease;

use App\Events\Lease\LeaseDepositRefunded;
use App\Models\Agency;
use App\Models\Enums\Currency;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\User;
use App\Services\Inventory\InventoryRetention;
use App\Services\Media\PrivateMediaAccess;
use App\Services\Model\PayoutService;
use App\Services\Model\ReferenceNumberGenerator;
use App\Services\Property\BailleurDuBien;
use Illuminate\Support\Facades\DB;

/**
 * TCK-088 — Caution refund at lease end.
 *
 * Single-shot operation: a lease's deposit is settled once — refunded in full,
 * or refunded in part with the rest retained. The retained portion is captured
 * via `reason` + a retention Invoice; the cash actually returned to the tenant
 * flows through a `Payout` outflow. `deposit_remaining` deducts both what was
 * refunded and the live retention (VERIF-594 passe 4, P4-1/P4-2), so a partial
 * refund leaves nothing to refund: a second refund is refused
 * (`deposit_refund.already_refunded`). It reopens only when a refund is refused
 * or fails (its retention invoice falls with it) or when the agency cancels the
 * retention invoice itself — then what is refundable is exactly that amount.
 *
 * The legacy `deposit_refund` LeasePayment row created by the previous
 * implementation is preserved to keep TCK-027 receipts/journal coherent.
 */
class DepositRefundService
{
    /**
     * @param  array<string,mixed>  $data  amount, reason?, attachments?: list<int>
     * @return array{lease: Lease, payment: LeasePayment, payout: ?Payout, invoice: ?Invoice} sans reversement ni facture quand le bailleur détient la caution
     */
    public function refund(Lease $lease, User $issuedBy, array $data): array
    {
        // Cheap pre-flight: status / non-zero deposit / amount shape don't
        // change under contention so they're worth failing fast on.
        abort_code_unless(GestesDuBail::enFinDeBail($lease), 422, 'deposit_refund.lease_not_ended');

        // ADR-0174 — une vente annulée rend tout ce que l'acheteur a versé, acompte prévu ou non.
        $deposit = $lease->type === LeaseType::Sale ? $lease->collectedDeposit() : (float) ($lease->deposit_amount ?? 0);
        abort_code_if($deposit <= 0, 422, 'deposit_refund.no_deposit');

        // TCK-736 (P04.08) — rendu, retenu et cumul s'arrondissent à l'unité de la devise du bail.
        $currency = $lease->currency?->value ?? 'XOF';
        $amount = Currency::roundAmount((float) ($data['amount'] ?? 0), $currency);
        abort_code_if($amount <= 0, 422, 'deposit_refund.amount_required');

        $reason = isset($data['reason']) ? trim((string) $data['reason']) : '';

        $result = DB::transaction(function () use ($lease, $issuedBy, $amount, $reason, $currency, $data) {
            // Re-fetch under a row lock so two concurrent partial refunds can't
            // each observe `deposit_refunded_amount=0` and over-credit the
            // tenant. The remaining-amount and partial-vs-full checks are
            // evaluated against the locked state, not the stale input.
            $lease = Lease::query()
                ->whereKey($lease->id)
                ->lockForUpdate()
                ->firstOrFail();

            // TCK-3011 — le statut se rejuge sur la ligne verrouillée : un bail échu renouvelé entre la
            // lecture et l'écriture passe sa caution au bail suivant (`LeaseRenewalService::handOver`), elle
            // ne se rend pas. Le contrôle d'avant le verrou garde l'ordre des refus.
            abort_code_unless(GestesDuBail::enFinDeBail($lease), 422, 'deposit_refund.lease_not_ended');

            // TCK-2375 (P04.10) — une caution jamais encaissée ne se rend pas : le reste la borne
            // (`Lease::collectedDeposit`), et le refus le dit plutôt que « déjà remboursée ».
            abort_code_if($lease->collectedDeposit() <= 0, 422, 'deposit_refund.not_collected');

            // P351.02 (ADR-0159, point 4) — reçue par le bailleur, la caution est chez lui : lui seul la rend, sans l'agence.
            $parLeBailleur = $lease->cautionChezLeBailleur();
            abort_code_if($parLeBailleur && ! BailleurDuBien::est($issuedBy, $lease->landlord_id, $lease->agency_id, $lease), 422, 'deposit_refund.held_by_landlord');

            $remaining = (float) $lease->deposit_remaining;
            abort_code_if($remaining <= 0, 422, 'deposit_refund.already_refunded');
            abort_code_if(
                $amount > $remaining + 0.001,
                422,
                'deposit_refund.exceeds_remaining'
            );

            $isPartial = $amount + 0.001 < $remaining;
            abort_code_if($isPartial && $reason === '', 422, 'deposit_refund.reason_required');

            $retained = Currency::roundAmount($remaining - $amount, $currency);
            $now = now();

            $payment = (new LeasePayment)->fill([
                'lease_id' => $lease->id,
                'reference_number' => ReferenceNumberGenerator::leasePayment(),
                'payer_id' => $lease->tenant_id,
                'collector_id' => $issuedBy->id,
                'payment_type' => LeasePaymentType::DepositRefund->value,
                'amount' => $amount,
                'currency' => $currency,
                'status' => $parLeBailleur ? PaymentStatus::Paid : PaymentStatus::Pending,
                'paid_at' => $parLeBailleur ? $now : null,
                'due_date' => $now->copy()->addDays(30)->toDateString(),
                'period_start' => $now->toDateString(),
                'period_end' => $now->copy()->addDays(30)->toDateString(),
                'notes' => $reason !== '' ? $reason : null,
            ]);
            $payment->received_by_landlord = $parLeBailleur;
            $payment->save();

            $invoice = null;
            // La part qu'il retient reste chez lui : elle se lit sur le bail, et l'agence n'a rien à facturer.
            if ($retained > 0 && $lease->tenant_id && ! $parLeBailleur) {
                $invoice = Invoice::create([
                    'invoiceable_type' => Lease::class,
                    'invoiceable_id' => $lease->id,
                    'customer_id' => $lease->tenant_id,
                    'issued_by_id' => $issuedBy->id,
                    'agency_id' => $lease->agency_id,
                    'reference_number' => ReferenceNumberGenerator::invoice(),
                    'status' => InvoiceStatus::Draft->value,
                    'issue_date' => $now->toDateString(),
                    'due_date' => $now->copy()->addDays(30)->toDateString(),
                    'subtotal' => $retained,
                    'tax_rate' => 0,
                    'tax_amount' => 0,
                    'total_amount' => $retained,
                    'currency' => $currency,
                    'notes' => __('messages.deposit_retention_invoice_line', [
                        'reason' => $reason,
                    ]),
                ]);
            }

            // TCK-594 (VERIF-594 M-3) — rendre la caution est une sortie d'argent : elle naît par le
            // même seuil que tout reversement, jugé sous le verrou de la ligne agence (pris après
            // celui du bail, l'ordre de toute création). Seule la destination du locataire reste hors
            // contrôle (il n'a pas toujours de compte) — l'approbation, non. Un bail hors agence n'a
            // pas de seuil : la caution naît `pending`.
            $agency = $lease->agency_id !== null
                ? Agency::query()->whereKey($lease->agency_id)->lockForUpdate()->first()
                : null;
            $status = $agency === null ? PayoutStatus::Pending : app(PayoutService::class)->initialStatus(
                $agency, $amount, $currency, null, PayeeRole::Tenant, $lease->tenant_id !== null ? (int) $lease->tenant_id : null,
            );

            $payout = $parLeBailleur ? null : Payout::create([
                'lease_id' => $lease->id,
                'agency_id' => $lease->agency_id,
                'landlord_id' => $lease->landlord_id,
                // TCK-594 (ADR-0039 §2) — l'argent rendu au LOCATAIRE : ce n'est pas un reversement au
                // bailleur, et aucun lecteur de « reversé au bailleur » ne doit le compter.
                'payee_role' => PayeeRole::Tenant->value,
                'issued_by_id' => $issuedBy->id,
                'reference_number' => ReferenceNumberGenerator::payout(),
                'status' => $status->value,
                'period_start' => $now->toDateString(),
                'period_end' => $now->toDateString(),
                'gross_amount' => $amount,
                'commission_amount' => 0,
                'net_amount' => $amount,
                'currency' => $currency,
                'notes' => __('messages.deposit_refund_payout_note', [
                    'reference' => $lease->reference_number,
                ]),
                // VERIF-594 passe 3 (P3-1, P3-2) — la restitution porte ses deux pièces : la ligne
                // `deposit_refund` du bail et la facture de retenue. Refusée ou échouée, elle les défait
                // par ce lien (`PayoutService::releaseDeposit`), jamais en les cherchant par montant.
                'metadata' => [
                    'lease_payment_id' => $payment->id,
                    'invoice_id' => $invoice?->id,
                ],
            ]);

            $totalRefunded = Currency::roundAmount((float) ($lease->deposit_refunded_amount ?? 0) + $amount, $currency);
            $lease->forceFill([
                'deposit_refunded_amount' => $totalRefunded,
                'deposit_refunded_at' => $now,
                'deposit_refund_reason' => $reason !== '' ? $reason : $lease->deposit_refund_reason,
                ...($parLeBailleur ? ['deposit_retained_amount' => $retained > 0 ? $retained : null] : []),
            ])->save();

            $attachments = $data['attachments'] ?? [];
            foreach ($attachments as $mediaId) {
                $lease->media()
                    ->where('id', $mediaId)
                    ->update(['collection_name' => 'lease_deposit_refund']);
            }

            $uploads = $data['uploads'] ?? [];
            foreach ($uploads as $upload) {
                $lease->addMedia($upload)->toMediaCollection('lease_deposit_refund');
            }

            activity('Lease')
                ->performedOn($lease)
                ->causedBy($issuedBy)
                ->withProperties([
                    'refunded' => $amount,
                    'retained' => $retained,
                    'reason' => $reason !== '' ? $reason : null,
                    'payout_id' => $payout?->id,
                    ...($parLeBailleur ? ['returned_by_landlord' => true] : []),
                    'invoice_id' => $invoice?->id,
                ])
                ->event('deposit_refunded')
                ->log('deposit_refunded');

            $lease->refresh();
            LeaseDepositRefunded::dispatch($lease, $payment, $payout, $invoice, $amount, $retained, $reason);

            return [
                'lease' => $lease,
                'payment' => $payment->fresh(),
                'payout' => $payout?->fresh(),
                'invoice' => $invoice?->fresh(),
            ];
        });

        $agency = $lease->agency_id !== null ? Agency::query()->find($lease->agency_id) : null;
        if ($agency !== null && $result['payout'] !== null) {
            app(PayoutService::class)->notifyApprovers($result['payout'], $agency);
        }

        return $result;
    }

    /**
     * Read-only state of the deposit refund flow for a given lease.
     *
     * @return array{
     *     deposit_amount: float,
     *     deposit_refunded_amount: float,
     *     deposit_remaining: float,
     *     deposit_refunded_at: ?string,
     *     deposit_refund_reason: ?string,
     *     state: 'none'|'partial'|'full',
     *     held_by_landlord: bool,
     *     payout_pending: bool,
     *     attachments: list<array{id:int,name:string,url:string}>,
     * }
     */
    public function state(Lease $lease): array
    {
        $deposit = $lease->type === LeaseType::Sale ? $lease->collectedDeposit() : (float) ($lease->deposit_amount ?? 0);
        $refunded = (float) ($lease->deposit_refunded_amount ?? 0);
        $remaining = (float) $lease->deposit_remaining;

        // VERIF-594 passe 4 — `full` dit que toute la caution est rendue, `partial` qu'une part l'est
        // (le reste retenu) : une restitution partielle solde la caution (`deposit_remaining` à 0)
        // sans être pour autant intégrale.
        $state = 'none';
        if ($refunded > 0 && $refunded + 0.001 >= $deposit) {
            $state = 'full';
        } elseif ($refunded > 0) {
            $state = 'partial';
        }

        $attachments = $lease->getMedia('lease_deposit_refund')
            ->map(fn ($media) => [
                'id' => $media->id,
                'name' => $media->name,
                // TCK-539 — URL d'API signée, jamais l'URL directe du fichier.
                'url' => app(PrivateMediaAccess::class)->signedUrl($media),
            ])
            ->values()
            ->all();

        return [
            'deposit_amount' => $deposit,
            'deposit_refunded_amount' => $refunded,
            'deposit_remaining' => $remaining,
            'deposit_refunded_at' => $lease->deposit_refunded_at?->toISOString(),
            'deposit_refund_reason' => $lease->deposit_refund_reason,
            'state' => $state,
            // P351.02 — « vous la détenez » pour le bailleur, « détenue par le bailleur » pour l'agence.
            'held_by_landlord' => $lease->cautionChezLeBailleur(),
            // P355.03 — une restitution enregistrée n'est pas encore versée : l'écran ne dit pas « remboursée ».
            'payout_pending' => Payout::query()->where('lease_id', $lease->id)->where('payee_role', PayeeRole::Tenant->value)
                ->whereNull('refunded_payment_id')->whereIn('status', array_column(PayoutStatus::upcoming(), 'value'))->exists(),
            'attachments' => $attachments,
        ] + InventoryRetention::proposedFor($lease); // TCK-2646 — la retenue proposée par la dernière sortie signée.
    }
}
