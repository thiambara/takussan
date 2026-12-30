<?php

namespace App\Services\Maintenance;

use App\Models\Enums\InvitationStatus;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Invitation;
use App\Models\MaintenanceRequest;
use App\Services\Onboarding\ServiceProviderOnboardingService;
use Illuminate\Database\Eloquent\Builder;

/**
 * P305.05 (TCK-3593) — les prestataires que l'agence du bien a invités POUR une intervention
 * (`metadata.from_maintenance_request_id`), tant qu'ils peuvent encore la prendre : demande libre et non commencée,
 * lien non consommé, invitation en attente ou acceptée. L'échéance est celle annoncée à l'invité, indicative
 * (ADR-0122 § 6).
 */
class InvitesDeLIntervention
{
    public function __construct(private readonly ServiceProviderOnboardingService $onboarding) {}

    /** @return list<array{id: int, name: ?string, state: 'sent'|'accepted', invited_at: ?string, respond_by: ?string}> */
    public function de(MaintenanceRequest $mr): array
    {
        $agencyId = $mr->bienSuivi()?->agency_id;
        if ($agencyId === null || $mr->assigned_to !== null
            || ! in_array($mr->status, [MaintenanceStatus::Open, MaintenanceStatus::Acknowledged], true)) {
            return [];
        }

        return Invitation::query()
            ->with(['invitedUser', 'agency'])
            ->where('agency_id', $agencyId)
            ->where('role', 'service_provider')
            ->where('metadata->from_maintenance_request_id', (string) $mr->id)
            ->whereNull('metadata->deep_link_consumed_at')
            ->where(fn (Builder $q) => $q
                ->where('status', InvitationStatus::Accepted->value)
                ->orWhere(fn (Builder $enAttente) => $enAttente->pending()))
            ->orderByDesc('id')
            ->get()
            ->map(fn (Invitation $invitation): array => [
                'id' => $invitation->id,
                'name' => $this->nom($invitation),
                'state' => $invitation->status === InvitationStatus::Accepted ? 'accepted' : 'sent',
                'invited_at' => $invitation->created_at?->toIso8601String(),
                'respond_by' => $this->onboarding->echeanceDeReponse($invitation)?->toIso8601String(),
            ])
            ->all();
    }

    /** Le nom du compte une fois l'invitation acceptée ; avant, celui que l'agence a saisi, sinon le contact invité. */
    private function nom(Invitation $invitation): ?string
    {
        $compte = $invitation->status === InvitationStatus::Accepted ? $invitation->invitedUser : null;
        $saisi = trim(data_get($invitation->metadata, 'first_name').' '.data_get($invitation->metadata, 'last_name'));

        return trim($compte?->first_name.' '.$compte?->last_name) ?: ($saisi ?: $invitation->inviteeContact());
    }
}
