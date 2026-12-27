<?php

namespace App\Services\Agency;

use App\Models\Agency;
use App\Models\BookingPayment;
use App\Models\Contracts\HasAuditAgency;
use App\Models\Conversation;
use App\Models\Document;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Property;
use App\Models\Task;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

/**
 * TCK-3314 (P276.02 ; ADR-0048, amendement du 2026-12-23) — l'agence de l'OBJET qu'une requête écrit, quand la route le
 * désigne : sa colonne, ou celle de ce qui le porte (le bien d'une visite, le bail d'un fil, le porteur d'un document).
 * Le bien et le bail en corbeille comptent : leur agence reste la leur.
 */
class AgenceDeLObjet
{
    /** @return list<int> les agences des objets que la route désigne ; vide si elle n'en désigne aucune */
    public function visees(Request $request): array
    {
        $objets = array_values($request->route()?->parameters() ?? []);
        $objets[] = self::paiementVise($request);

        $agences = array_map(
            fn (mixed $objet): ?int => $objet instanceof Model ? $this->pour($objet) : null,
            $objets,
        );

        return array_values(array_unique(array_filter($agences, fn (?int $id): bool => $id !== null)));
    }

    /** Le paiement que désignent `{paymentType}/{paymentId}`, que la route ne lie pas à un modèle. */
    public static function paiementVise(Request $request): ?Model
    {
        $id = $request->route('paymentId');

        return $id === null ? null : match ($request->route('paymentType')) {
            'booking-payments' => BookingPayment::query()->find($id),
            'lease-payments' => LeasePayment::query()->find($id),
            'invoices' => Invoice::query()->find($id),
            default => null,
        };
    }

    /** `null` : l'objet n'est d'aucune agence, ou rien ici ne sait dire laquelle. */
    public function pour(Model $objet): ?int
    {
        if ($objet instanceof Agency) {
            return (int) $objet->getKey();
        }

        // `getAttributes()`, jamais l'accesseur : `User::getAgencyIdAttribute()` rend l'agence du profil ACTIF.
        $colonnes = $objet->getAttributes();
        if (($colonnes['agency_id'] ?? null) !== null) {
            return (int) $colonnes['agency_id'];
        }
        if (($colonnes['lease_id'] ?? null) !== null
            && ($agence = Lease::withTrashed()->whereKey($colonnes['lease_id'])->value('agency_id')) !== null) {
            return (int) $agence;
        }
        if (($colonnes['property_id'] ?? null) !== null) {
            $agence = Property::withTrashed()->whereKey($colonnes['property_id'])->value('agency_id');

            return $agence === null ? null : (int) $agence;
        }
        $porteur = match (true) {
            $objet instanceof Conversation => $objet->maintenanceRequest ?? $objet->objetDuSujet(),
            $objet instanceof Document => $objet->porteur(),
            $objet instanceof Task => $objet->taskable,
            $objet instanceof Media => $objet->model,
            default => null,
        };
        if ($porteur instanceof Model) {
            return $this->pour($porteur);
        }

        // Après le porteur : l'agence du JOURNAL se tait pour une pièce de profil (TCK-4024), pas celle de l'objet.
        return $objet instanceof HasAuditAgency ? $objet->auditAgencyId() : null;
    }
}
