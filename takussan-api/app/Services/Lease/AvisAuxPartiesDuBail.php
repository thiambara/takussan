<?php

namespace App\Services\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\User;
use App\Services\Model\NotificationService;
use App\Services\Notifications\ContactSansCompte;
use App\Services\Notifications\NotificationRenderer;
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
            $this->auBailleur($lease, $auBailleur, $params);
        }
    }

    /**
     * P355.08 — la pénalité de retard réglée seule, comme un loyer reçu : le locataire, même sans compte, et le bailleur,
     * sauf l'auteur du geste. À un compte, aucun canal mobile (TCK-1002).
     */
    public function penaliteReglee(LeasePayment $echeance, ?User $par = null): void
    {
        $lease = $echeance->loadMissing(['lease.property', 'lease.tenant.user', 'lease.landlord'])->lease;
        if ($lease === null) {
            return;
        }
        $params = [
            'amount' => NotificationRenderer::money((float) $echeance->late_fee_amount, $echeance->currency),
            'property' => $lease->property?->title,
        ];
        $locataire = $lease->tenant?->user;
        if ($locataire === null) {
            $this->auLocataire($lease, NotificationCode::LeasePaymentLateFeeRecorded, $params);
        } elseif (! $locataire->is($par)) {
            $this->notifications->send($locataire, NotificationCode::LeasePaymentLateFeeRecorded, $params, NotificationTarget::of('lease', $lease->id), mobileBorne: false);
        }
        $this->auBailleur($lease, NotificationCode::LeasePaymentLateFeeReceivedLandlord, $params, $par);
    }

    /**
     * Le bailleur du bail, sauf s'il est l'auteur du geste.
     *
     * @param  array<string, mixed>  $params
     */
    public function auBailleur(Lease $lease, NotificationCode $code, array $params, ?User $par = null): void
    {
        $lease->loadMissing(['landlord', 'tenant', 'property']);
        if ($lease->landlord === null || $lease->landlord->is($par)) {
            return;
        }
        $complet = $params + [
            'reference' => $lease->reference_number ?? '#'.$lease->id,
            'property' => $lease->property?->title,
            'tenant' => trim(($lease->tenant?->first_name ?? '').' '.($lease->tenant?->last_name ?? '')),
        ];
        // L'avis ne garde que ce que son code annonce.
        $this->notifications->send($lease->landlord, $code, array_intersect_key($complet, $code->params() + $code->optionalParams()), NotificationTarget::of('lease', $lease->id));
    }

    /** @param  array<string, mixed>  $params */
    public function auLocataire(Lease $lease, NotificationCode $code, array $params): void
    {
        $target = NotificationTarget::of('lease', $lease->id);
        $tenant = $lease->loadMissing(['tenant.user', 'property'])->tenant;
        $params = array_intersect_key($params + [
            'reference' => $lease->reference_number ?? '#'.$lease->id,
            'property' => $lease->property?->title,
        ], $code->params() + $code->optionalParams());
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
