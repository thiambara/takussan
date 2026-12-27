<?php

namespace App\Services\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Services\Model\NotificationService;
use App\Services\Notifications\ContactSansCompte;
use Illuminate\Support\Facades\Log;

/**
 * L'avis d'un bail ou d'une de ses échéances, au locataire et au bailleur. Le locataire est joint comme pour sa quittance (TCK-2320) : son
 * compte, et le numéro de sa fiche faute de téléphone vérifié ; sans compte, son téléphone. Aucun lien porteur.
 */
class AvisAuxPartiesDuBail
{
    public function __construct(private readonly NotificationService $notifications) {}

    /**
     * @param  array<string, mixed>  $params  sans le bien ni le locataire, ajoutés ici ; `$auBailleur` nul quand un autre avis le lui dit
     */
    public function envoyer(LeasePayment $echeance, NotificationCode $auLocataire, ?NotificationCode $auBailleur, array $params): void
    {
        $lease = $echeance->loadMissing(['lease.property', 'lease.tenant.user', 'lease.landlord'])->lease;
        if ($lease === null) {
            return;
        }
        $params['property'] = $lease->property?->title;

        $this->auLocataire($lease, $auLocataire, $params);

        if ($auBailleur !== null) {
            $this->auBailleur($echeance, $auBailleur, $params);
        }
    }

    /** @param  array<string, mixed>  $params  sans le bien ni le locataire */
    public function auBailleur(LeasePayment $echeance, NotificationCode $code, array $params): void
    {
        $lease = $echeance->loadMissing(['lease.property', 'lease.tenant', 'lease.landlord'])->lease;
        if ($lease?->landlord === null) {
            return;
        }
        $this->notifications->send($lease->landlord, $code, $params + [
            'property' => $lease->property?->title,
            'tenant' => trim(($lease->tenant?->first_name ?? '').' '.($lease->tenant?->last_name ?? '')),
        ], NotificationTarget::of('lease', $lease->id));
    }

    /** @param  array<string, mixed>  $params */
    public function auLocataire(Lease $lease, NotificationCode $code, array $params): void
    {
        $target = NotificationTarget::of('lease', $lease->id);
        $tenant = $lease->tenant;
        if ($tenant?->user) {
            $this->notifications->send($tenant->user, $code, $params, $target);
            $relais = ContactSansCompte::relaisMobileDuCompte($tenant->user, ContactSansCompte::fromCustomer($tenant));
            if ($relais !== null) {
                $this->notifications->send($relais, $code, $params, $target);
            }
        } elseif ($tenant !== null && ($contact = ContactSansCompte::fromCustomer($tenant))->hasPhone()) {
            $this->notifications->send($contact, $code, $params, $target);
        } else {
            Log::info('[lease] avis non envoyé — locataire sans compte ni téléphone valide', [
                'code' => $code->value,
                'lease_id' => $lease->id,
            ]);
        }
    }
}
