<?php

namespace App\Services\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Models\Enums\Currency;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Services\Dashboard\CollectedPayments;
use App\Services\Model\NotificationService;
use App\Services\Notifications\NotificationRenderer;

/**
 * TCK-3535 (P297.06) — l'échéancier émis APRÈS l'activation (à la main, ou rattrapé par la file après un
 * échec) : le locataire qui a un compte l'apprend par la cloche et l'e-mail, avec la date et le montant de
 * ce qu'il doit payer en premier. L'activation ordinaire n'en envoie pas : elle a son avis de bienvenue.
 */
class AvisDEcheancierTardif
{
    public function __construct(private readonly NotificationService $notifications) {}

    /**
     * L'échéancier est déjà validé en base : un avis qui échoue est rapporté, et ne fait passer ni le
     * geste de l'agence ni la tâche pour manqués (rejoués, ils n'écriraient plus rien).
     *
     * @param  int  $ecrites  le nombre d'échéances que l'émission vient d'écrire
     */
    public function envoyer(Lease $lease, int $ecrites): void
    {
        if ($ecrites > 0) {
            rescue(fn () => $this->aviser($lease));
        }
    }

    private function aviser(Lease $lease): void
    {
        $locataire = $lease->loadMissing(['tenant.user', 'property'])->tenant?->user;
        $dues = CollectedPayments::leaseOwed()->where('lease_payments.lease_id', $lease->id)->orderBy('lease_payments.due_date')->get();
        $premiere = $dues->first();
        if ($locataire === null || $premiere === null) {
            return;
        }

        // Tout ce qui est dû ce premier jour : la caution, ou le loyer et ses charges (TCK-2679), chaque
        // solde arrondi avant la somme, comme dans les relances.
        $montant = $dues
            ->filter(fn (LeasePayment $due): bool => $due->due_date->isSameDay($premiere->due_date))
            ->sum(fn (LeasePayment $due): float => Currency::roundAmount((float) $due->remaining_amount, $due->currency));

        $this->notifications->send($locataire, NotificationCode::LeasePaymentScheduleIssued, [
            'amount' => NotificationRenderer::money($montant, $premiere->currency),
            'due_date' => $premiere->due_date->toDateString(),
            'property' => $lease->property?->title,
        ], NotificationTarget::of('lease', $lease->id));
    }
}
