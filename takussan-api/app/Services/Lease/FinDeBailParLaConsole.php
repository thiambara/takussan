<?php

namespace App\Services\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Lease;
use App\Models\User;
use App\Services\Membership\MembresJoignables;
use Illuminate\Support\Facades\DB;

/**
 * P345.02 (TCK-3991 ; ADR-0048, amendement du 2026-12-26, point 2) — la console met fin au bail d'un hôte `individual` bloqué,
 * quand personne d'autre ne peut agir du côté du bailleur : un préavis ordinaire, au terme prévu par le bail, sans indemnité
 * pour le locataire. `ConfirmEarlyTerminationsJob` clôt le bail à la date dite.
 */
class FinDeBailParLaConsole
{
    public function __construct(
        private readonly EarlyTerminationService $preavis,
        private readonly AvisAuxPartiesDuBail $avis,
    ) {}

    /**
     * Le geste est-il ouvert sur ce bail ? Une agence `standard` reçoit un administrateur de la console, jamais ce geste ;
     * une vente n'est pas un bail à terminer.
     */
    public static function ouverte(Lease $bail): bool
    {
        return $bail->status === LeaseStatus::Active
            && $bail->type !== LeaseType::Sale
            && $bail->agency?->kind === AgencyKind::Individual
            && $bail->landlord?->canOpenSession() !== true
            && ! MembresJoignables::profils(AgencyRoleBaseType::AgencyAdmin, (int) $bail->agency_id)->exists()
            && ! MembresJoignables::profils(AgencyRoleBaseType::Agent, (int) $bail->agency_id)->exists();
    }

    public function finir(Lease $bail, User $operateur, string $motif): Lease
    {
        $termine = DB::transaction(function () use ($bail, $operateur, $motif): Lease {
            // Jugé sur la ligne verrouillée : deux gestes ensemble n'en posent qu'un.
            $locked = Lease::query()->whereKey($bail->getKey())->lockForUpdate()->firstOrFail();
            abort_code_unless(self::ouverte($locked), 403, 'lease.console_end_not_open');

            // Le motif reste au journal : `early_termination_reason` se lit par le locataire.
            $termine = $this->preavis->request($locked, $operateur, [
                'effective_date' => $this->preavis->premiereDateDEffet($locked)->toDateString(),
                'requested_by_role' => PartieDeLaRupture::PLATEFORME,
            ], sansIndemnite: true);

            activity('Lease')
                ->performedOn($termine)
                ->causedBy($operateur)
                ->withProperties([
                    'reason' => $motif,
                    'effective_date' => $termine->early_termination_effective_date->toDateString(),
                ])
                ->event('super_admin_lease_ended')
                ->log('super_admin_lease_ended');

            return $termine;
        });

        // Après le COMMIT : un avis qui échoue est rapporté, il ne défait pas le préavis.
        rescue(fn () => $this->avis->auLocataire($termine, NotificationCode::LeaseEndedByPlatform, [
            'reference' => $termine->reference_number,
            'property' => $termine->property?->title,
            'effective_date' => $termine->early_termination_effective_date->toDateString(),
        ]));

        return $termine;
    }
}
