<?php

namespace App\Services\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Models\Booking;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\LeaseType;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use App\Services\Booking\BookingStakeholders;
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Model\NotificationService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Throwable;

/**
 * TCK-3606 (P300.03, ADR-0041, amendement du 2026-12-25) — les séjours CONFIRMÉS qu'un bail recouvre. L'agence est
 * prévenue avant (`confirmed_stays` de `LeaseDefaults`) et après l'activation ; rien n'est refusé ni annulé : une personne
 * tranche, comme pour un conflit d'import. Le sens inverse, un séjour demandé sous un bail, est refusé par
 * `PropertyAvailabilityService`.
 */
final class SejoursSousBail
{
    public function __construct(
        private readonly BookingStakeholders $parties,
        private readonly MembershipCapabilityResolver $membership,
        private readonly NotificationService $avis,
    ) {}

    /**
     * Les séjours confirmés du bien, non finis, du plus proche au plus lointain ; ceux que `$bail` recouvre, quand il est
     * donné. Le jour du départ n'est pas une nuit, la fin du bail en est une.
     *
     * @return Builder<Booking>
     */
    public static function confirmes(Property|int $bien, ?Lease $bail = null): Builder
    {
        return Booking::query()
            ->where('property_id', $bien instanceof Property ? $bien->id : $bien)
            ->where('kind', BookingKind::Stay->value)
            ->where('status', BookingStatus::Confirmed->value)
            ->where('end_date', '>', now()->toDateString())
            ->when($bail !== null, fn (Builder $q) => $q
                ->where('end_date', '>', $bail->start_date->toDateString())
                ->when(BauxEnCours::finEffective($bail), fn (Builder $q, $fin) => $q->where('start_date', '<=', $fin->toDateString())))
            ->orderBy('start_date')->orderBy('id');
    }

    /** L'avis d'après l'activation, un par personne. Le bail est actif : un avis qui lève se rapporte, il ne le défait pas. */
    public function prevenir(Lease $bail): void
    {
        if ($bail->type === LeaseType::Sale) {
            return;
        }

        try {
            $sejours = self::confirmes((int) $bail->property_id, $bail)->get(['id', 'start_date', 'end_date']);
            $bien = $bail->property;
            if ($sejours->isEmpty() || $bien === null) {
                return;
            }

            foreach ($this->destinataires($bail, $bien) as $personne) {
                $this->avis->send($personne, NotificationCode::LeaseOverlapsConfirmedStays, [
                    'reference' => $bail->reference_number ?? (string) $bail->id,
                    'property' => $bien->title,
                    'count' => $sejours->count(),
                    'start_date' => $sejours->first()->start_date->toDateString(),
                    'end_date' => $sejours->first()->end_date->toDateString(),
                ], NotificationTarget::of('lease', $bail->id));
            }
        } catch (Throwable $e) {
            report($e);
        }
    }

    /**
     * L'équipe du bien et le négociateur du bail ; sans personne de l'agence parmi eux, ses admins.
     *
     * @return Collection<int, User>
     */
    private function destinataires(Lease $bail, Property $bien): Collection
    {
        $agence = $bail->agency_id !== null ? (int) $bail->agency_id : null;
        $estPersonnel = fn (?User $u): bool => $u !== null && $agence !== null && $this->membership->isStaffAt($u, $agence);
        $equipe = $this->parties->propertyTeam($bien);
        if ($estPersonnel($bail->agent)) {
            $equipe->push($bail->agent);
        }

        return ($equipe->contains($estPersonnel) ? $equipe : $equipe->merge(AdminsDeLAgence::destinataires($agence)))
            ->unique('id')->values();
    }
}
