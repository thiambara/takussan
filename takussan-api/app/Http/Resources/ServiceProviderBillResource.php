<?php

namespace App\Http\Resources;

use App\Http\Resources\Bases\BaseResource;
use App\Services\Lecture\Decideur;
use App\Services\Maintenance\GestesDeLaFactureDIntervention;
use App\Services\Media\PrivateMediaAccess;
use Illuminate\Http\Request;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

/** TCK-594 (ADR-0039 §8) — la facture d'intervention. */
class ServiceProviderBillResource extends BaseResource
{
    /** @var array<string, bool>|null */
    private ?array $gestes = null;

    private bool $nommerLeDecideur = false;

    /**
     * P257.12 (TCK-3135, ADR-0139) — les gestes du lecteur, jugés par le contrôleur
     * ({@see GestesDeLaFactureDIntervention}) : la fiche toujours, une ligne de liste sur `include=abilities`.
     *
     * @param  array<string, bool>|null  $gestes
     */
    public function avecGestes(?array $gestes): static
    {
        $this->gestes = $gestes;

        return $this;
    }

    /** TCK-3708 — l'appelant a jugé que ce lecteur peut lire qui a décidé ({@see Decideur::lisiblePar()}). */
    public function avecDecideur(bool $nommer): static
    {
        $this->nommerLeDecideur = $nommer;

        return $this;
    }

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'maintenance_request_id' => $this->maintenance_request_id,
            'agency_id' => $this->agency_id,
            'property_id' => $this->property_id,
            'provider_id' => $this->provider_id,
            'reference_number' => $this->reference_number,
            'provider_reference' => $this->provider_reference,
            'amount' => (float) $this->amount,
            'currency' => $this->currency?->value ?? 'XOF',
            'exceeds_quote' => (bool) $this->exceeds_quote,
            'status' => $this->status?->value,
            'validated_by_id' => $this->validated_by_id,
            'validated_at' => $this->iso($this->validated_at),
            // TCK-3708 (P314.09) — qui a validé ou rejeté : posé par `avecDecideur()`, pour le seul personnel de l'agence.
            'decided_by' => $this->when($this->nommerLeDecideur, fn (): ?array => Decideur::nom($this->validator)),
            'rejection_reason' => $this->rejection_reason,
            'rechargeable_to_landlord' => (bool) $this->rechargeable_to_landlord,
            'imputed_payout_id' => $this->imputed_payout_id,
            'created_at' => $this->iso($this->created_at),
            // TCK-2911 (ADR-0120 § 1) — l'instant de « Facturer », nul pour un brouillon et pour une
            // facture antérieure ; la pièce du prestataire, au détail seulement (médias chargés), en
            // URL d'API signée — la seule sortie d'un fichier privé.
            'submitted_at' => $this->iso($this->submitted_at),
            // P367.03 — ce que renvoie qui valide ou rejette (`expected_version`).
            'version' => $this->resource->versionLue(),
            'invoice' => $this->whenLoaded('media', fn (): ?array => $this->invoiceBlock()),
            // TCK-2654 — « Mes factures » du prestataire nomme l'intervention et le bien. Servis
            // seulement quand `include=` les charge, et réduits à leur titre : la ligne n'en dit pas
            // plus que la fiche que le lecteur de la facture lit déjà.
            'maintenance_request' => $this->whenLoaded('maintenanceRequest', fn (): ?array => $this->maintenanceRequest === null ? null : [
                'id' => $this->maintenanceRequest->id,
                'title' => $this->maintenanceRequest->title,
            ]),
            'property' => $this->whenLoaded('property', fn (): ?array => $this->property === null ? null : [
                'id' => $this->property->id,
                'title' => $this->property->title,
            ]),
            'abilities' => $this->when($this->gestes !== null, fn (): array => $this->droits($this->gestes)),
        ];
    }

    /** @return array{id: int, name: string, mime_type: ?string, size: int, url: string}|null */
    private function invoiceBlock(): ?array
    {
        $media = $this->resource->getFirstMedia('invoice');
        if (! $media instanceof Media) {
            return null;
        }

        return [
            'id' => $media->id,
            'name' => $media->file_name,
            'mime_type' => $media->mime_type,
            'size' => (int) $media->size,
            'url' => app(PrivateMediaAccess::class)->signedUrl($media),
        ];
    }
}
