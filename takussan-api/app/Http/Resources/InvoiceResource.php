<?php

namespace App\Http\Resources;

use App\Http\Resources\Bases\BaseResource;
use App\Models\User;
use App\Services\Invoice\GestesDeLaFacture;
use App\Services\Payments\DuplicatePayments;
use App\Services\Payments\InvoiceRefundNote;
use Illuminate\Http\Request;

class InvoiceResource extends BaseResource
{
    private ?User $viewer = null;

    /**
     * TCK-3011 (ADR-0139) — la fiche et les réponses de ses gestes (`InvoiceController::presenter`) :
     * `abilities` se juge pour ce lecteur. Jamais en liste (ADR-0139 § 5).
     */
    public function forViewer(?User $viewer): static
    {
        $this->viewer = $viewer;

        return $this;
    }

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'reference_number' => $this->reference_number,
            'invoiceable_id' => $this->invoiceable_id,
            'invoiceable_type' => $this->invoiceable_type,
            'customer_id' => $this->customer_id,
            'issued_by_id' => $this->issued_by_id,
            'agency_id' => $this->agency_id,
            'status' => $this->status?->value,
            // TCK-594 (ADR-0039 §7) — facture ou avoir, la facture annulée, et les avoirs reçus
            // (le front affiche l'avoir sur l'originale).
            // TCK-1182 (P100.03) — `whenHas` : sous un sparse fieldset qui ne lit pas la colonne, la clé
            // est omise au lieu d'une valeur inventée (montant à 0, nature ou devise par défaut).
            'kind' => $this->whenHas('kind', fn () => $this->kind?->value ?? 'invoice'),
            'credited_invoice_id' => $this->credited_invoice_id,
            'credit_notes' => $this->whenLoaded('creditNotes', fn () => $this->creditNotes->map(fn ($note) => [
                'id' => $note->id,
                'reference_number' => $note->reference_number,
                'total_amount' => (float) $note->total_amount,
                'issue_date' => $this->calendarDate($note->issue_date),
            ])->values()->all()),
            'issue_date' => $this->calendarDate($this->issue_date),
            'due_date' => $this->calendarDate($this->due_date),
            // TCK-3750 (P320.05) — quand elle a été réglée, et par quel moyen EN LIGNE ; `null` pour un règlement à la main.
            'paid_at' => $this->iso($this->paid_at),
            'paid_online_by' => $this->whenHas('metadata', fn (): ?string => $this->resource->paidOnlineBy()?->value),
            'subtotal' => $this->whenHas('subtotal', fn () => (float) $this->subtotal),
            'tax_rate' => $this->tax_rate !== null ? (float) $this->tax_rate : null,
            'tax_amount' => $this->tax_amount !== null ? (float) $this->tax_amount : null,
            'total_amount' => $this->whenHas('total_amount', fn () => (float) $this->total_amount),
            'currency' => $this->currency?->value,
            'notes' => $this->notes,
            // TCK-3742 (P320.02) — un encaissement en ligne n'a rien soldé et attend d'être rendu.
            'duplicate_refund_pending' => $this->whenHas('metadata', fn (): bool => DuplicatePayments::anyRefundPending($this->metadata)),
            // ADR-0159, points 7 et 9 — la plateforme a encaissé : l'agence n'a pas de geste ; et ce qui reste à rendre.
            'duplicate_refund_by_platform' => $this->whenHas('metadata', fn (): bool => DuplicatePayments::resteALaPlateformeSeule($this->metadata)),
            'duplicate_refund_amount' => $this->whenHas('metadata', fn (): ?float => DuplicatePayments::totalARendre($this->metadata)),
            // TCK-3746 (P320.04) — ce que le fournisseur a rendu du règlement, statut inchangé.
            'refund' => $this->whenHas('metadata', fn (): ?array => InvoiceRefundNote::of($this->metadata)),
            'created_at' => $this->iso($this->created_at),
            // TCK-3011 (ADR-0139) — chaque geste que l'API accepterait maintenant, policy et état compris.
            'abilities' => $this->when($this->viewer !== null, fn (): array => $this->droits(app(GestesDeLaFacture::class)->pour($this->viewer, $this->resource), lecteur: $this->viewer)),
        ];
    }
}
