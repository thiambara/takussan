<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\ServiceProvider\EndServiceProviderCollaborationRequest;
use App\Http\Requests\ServiceProvider\UpdateServiceProviderCollaborationRequest;
use App\Models\Agency;
use App\Models\Enums\CollaborationStatus;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\ServiceProviderAgencyCollaboration;
use App\Models\Profiles\ServiceProviderProfile;
use App\Services\Model\MaintenanceRequestService;
use App\Services\Profiles\ServiceProviderCollaborationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * TCK-592 — fin et pause d'une collaboration prestataire ↔ agence, des deux côtés.
 * Les règles vivent dans {@see ServiceProviderCollaborationService}.
 */
class ServiceProviderCollaborationController extends Controller
{
    /** Le plus de passages listés avant une pause ; au-delà, le compte seul. */
    private const PASSAGES_LISTES = 20;

    public function __construct(
        private readonly ServiceProviderCollaborationService $service,
        private readonly MaintenanceRequestService $maintenance,
    ) {}

    public function updateForAgency(
        UpdateServiceProviderCollaborationRequest $request,
        Agency $agency,
        ServiceProviderProfile $sp_profile,
    ): JsonResponse {
        $collaboration = ServiceProviderAgencyCollaboration::query()
            ->where('service_provider_profile_id', $sp_profile->id)
            ->where('agency_id', $agency->id)
            ->firstOrFail();

        $collaboration = $this->service->change(
            $collaboration,
            CollaborationStatus::from($request->validated('status')),
            $request->user(),
        );

        return $this->json(['data' => $this->present($collaboration)]);
    }

    /**
     * TCK-4052 (P354.07, ADR-0118) — les passages à venir du prestataire dans l'agence, lus avant de le mettre en pause :
     * qui peut le mettre en pause les lit. `meta.total` les compte tous, la liste s'arrête à {@see self::PASSAGES_LISTES}.
     */
    public function upcomingVisits(Request $request, Agency $agency, ServiceProviderProfile $sp_profile): JsonResponse
    {
        abort_unless($request->user()->can('manageCollaboration', [$sp_profile, $agency]), 403);
        $sp_profile->agencyCollaborations()->where('agency_id', $agency->id)->firstOrFail();

        if ($sp_profile->user_id === null) {
            return $this->json(['data' => [], 'meta' => ['total' => 0]]);
        }

        $passages = $this->maintenance->passagesAVenir((int) $sp_profile->user_id, (int) $agency->id);

        return $this->json([
            'data' => (clone $passages)->with('property:id,title')->limit(self::PASSAGES_LISTES)
                ->get(['id', 'title', 'scheduled_at', 'property_id'])
                ->map(fn (MaintenanceRequest $mr): array => [
                    'id' => $mr->id,
                    'title' => $mr->title,
                    'scheduled_at' => $this->instant($mr->scheduled_at),
                    'property_title' => $mr->property?->title,
                ])->all(),
            'meta' => ['total' => $passages->count()],
        ]);
    }

    public function endForProvider(
        EndServiceProviderCollaborationRequest $request,
        ServiceProviderAgencyCollaboration $collaboration,
    ): JsonResponse {
        $collaboration = $this->service->end($collaboration, $request->user());

        return $this->json(['data' => $this->present($collaboration)]);
    }

    /** @return array<string, mixed> */
    private function present(ServiceProviderAgencyCollaboration $collaboration): array
    {
        return [
            'id' => $collaboration->id,
            'service_provider_profile_id' => $collaboration->service_provider_profile_id,
            'agency_id' => $collaboration->agency_id,
            'status' => $collaboration->status?->value,
            'started_at' => $collaboration->started_at?->toDateString(),
            'ended_at' => $collaboration->ended_at?->toDateString(),
            'paused_by' => data_get($collaboration->metadata, 'paused_by'),
        ];
    }
}
