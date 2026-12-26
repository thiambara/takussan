<?php

namespace App\Services\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Models\LeasePayment;
use App\Services\Model\NotificationService;
use App\Services\Notifications\ContactSansCompte;
use Illuminate\Support\Facades\Log;

/**
 * L'avis d'une échéance au locataire et au bailleur. Le locataire est joint comme pour sa quittance (TCK-2320) : son
 * compte, et le numéro de sa fiche faute de téléphone vérifié ; sans compte, son téléphone. Aucun lien porteur.
 */
class AvisAuxPartiesDuBail
{
    public function __construct(private readonly NotificationService $notifications) {}

    /** @param  array<string, mixed>  $params  sans le bien ni le locataire, ajoutés ici */
    public function envoyer(LeasePayment $echeance, NotificationCode $auLocataire, NotificationCode $auBailleur, array $params): void
    {
        $lease = $echeance->loadMissing(['lease.property', 'lease.tenant.user', 'lease.landlord'])->lease;
        if ($lease === null) {
            return;
        }
        $target = NotificationTarget::of('lease', $lease->id);
        $params['property'] = $lease->property?->title;

        $tenant = $lease->tenant;
        if ($tenant?->user) {
            $this->notifications->send($tenant->user, $auLocataire, $params, $target);
            $relais = ContactSansCompte::relaisMobileDuCompte($tenant->user, ContactSansCompte::fromCustomer($tenant));
            if ($relais !== null) {
                $this->notifications->send($relais, $auLocataire, $params, $target);
            }
        } elseif ($tenant !== null && ($contact = ContactSansCompte::fromCustomer($tenant))->hasPhone()) {
            $this->notifications->send($contact, $auLocataire, $params, $target);
        } else {
            Log::info('[lease-payment] avis non envoyé — locataire sans compte ni téléphone valide', [
                'code' => $auLocataire->value,
                'lease_payment_id' => $echeance->id,
            ]);
        }

        if ($lease->landlord) {
            $this->notifications->send($lease->landlord, $auBailleur, $params + [
                'tenant' => trim(($tenant?->first_name ?? '').' '.($tenant?->last_name ?? '')),
            ], $target);
        }
    }
}
