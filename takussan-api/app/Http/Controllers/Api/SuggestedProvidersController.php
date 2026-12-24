<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Models\Activity;
use App\Models\Enums\MaintenanceCategory;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\User;
use App\Services\Model\MaintenanceRequestService;
use App\Support\CaseInsensitive;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/**
 * TCK-2652 — `GET /api/maintenance-requests/{id}/suggested-providers` : au plus trois prestataires du
 * carnet de l'agence du bien, pour « Choisir un prestataire » de la file « À dispatcher ».
 *
 * **La règle, déterministe, sans IA :**
 *
 *  1. **métier ↔ catégorie** — filtre : seuls les prestataires dont les métiers (`specialties`)
 *     contiennent l'un des métiers qui servent la catégorie de la demande, ou la catégorie elle-même
 *     ({@see MaintenanceCategory::matchingSpecialties()}, TCK-2713). Chaque suggestion porte la
 *     première de ces valeurs qu'il exerce ; `other` ne suggère personne ;
 *  2. **zone** — d'abord ceux dont une zone d'intervention (`service_areas`) nomme le quartier ou la
 *     ville du bien (casse, accents et espaces de bord ignorés) ;
 *  3. puis `average_rating` décroissante (avis approuvés ; sans avis, après) ;
 *  4. puis les interventions réalisées pour l'agence, décroissantes ; puis l'id, pour départager.
 *
 * TCK-3375 (P281.08) — avant tout cela, un prestataire qui a refusé CETTE demande passe après tous ceux qui
 * ne l'ont pas refusée. Il reste proposé (un autre créneau peut lui convenir) : `declined_at` date son
 * dernier refus. Un refus d'une autre demande ne compte pas.
 *
 * Seulement les prestataires assignables au bien : actifs, en collaboration active avec cette agence, au
 * compte joignable ({@see ServiceProviderProfile::scopeAssignableAt()}, TCK-3367). Lisible par qui lit le carnet de l'agence (`viewAny` du profil prestataire,
 * qui suit `maintenance.assign`) et voit la demande : ni un prestataire ni un locataire n'énumère le
 * carnet par cette route.
 */
class SuggestedProvidersController extends Controller
{
    public const LIMIT = 3;

    public function __invoke(Request $request, MaintenanceRequest $maintenanceRequest): JsonResponse
    {
        $user = $request->user();
        $this->authorize('view', $maintenanceRequest);

        // TCK-3369 (P281.04) — le bien suivi, corbeille comprise tant que l'intervention vit : la policy de la
        // fiche et l'assignation le lisent aussi. `property()`, nul en corbeille, rendait 403 ici seulement.
        $property = $maintenanceRequest->bienSuivi()?->loadMissing('address');
        $agency = $property?->agency;
        abort_if($agency === null || ! $user->can('viewAny', [ServiceProviderProfile::class, $agency]), 403);

        $trades = $maintenanceRequest->category?->matchingSpecialties() ?? [];
        if ($trades === []) {
            return $this->json(['data' => []]);
        }

        $places = array_values(array_filter([
            $this->fold($property->address?->neighborhood),
            $this->fold($property->address?->city),
        ]));

        $candidates = ServiceProviderProfile::query()
            ->assignableAt((int) $agency->id)
            ->where(function (Builder $q) use ($trades): void {
                foreach ($trades as $trade) {
                    $q->orWhereJsonContains('specialties', $trade);
                }
            })
            ->with('user:id,first_name,last_name,phone')
            ->withAvg(['reviews as average_rating' => fn (Builder $q) => $q->where('is_approved', true)], 'rating')
            ->withCount(['reviews as reviews_count' => fn (Builder $q) => $q->where('is_approved', true)])
            ->addSelect([
                'completed_interventions_count' => ServiceProviderProfile::completedInterventionsSubquery($agency->id),
                // TCK-2917 (ADR-0118 § 4) — « 1 créneau dépassé » : l'agence choisit en le voyant.
                'overdue_slots_count' => ServiceProviderProfile::overdueSlotsSubquery($agency->id),
            ])
            ->get();

        $refusals = $this->refusals($maintenanceRequest);

        $ranked = $candidates
            ->map(function (ServiceProviderProfile $profile) use ($places): array {
                $zone = collect($profile->service_areas ?? [])
                    ->first(fn (mixed $area): bool => is_string($area) && in_array($this->fold($area), $places, true));

                return [$profile, is_string($zone) ? $zone : null];
            })
            ->sort(function (array $a, array $b) use ($refusals): int {
                [$pa, $za] = $a;
                [$pb, $zb] = $b;

                // Croissant pour le refus (absent d'abord), décroissant pour la suite : d'où les côtés croisés.
                return [isset($refusals[$pa->user_id]), $zb !== null, $pb->average_rating !== null, (float) $pb->average_rating, (int) $pb->completed_interventions_count, $pa->id]
                    <=> [isset($refusals[$pb->user_id]), $za !== null, $pa->average_rating !== null, (float) $pa->average_rating, (int) $pa->completed_interventions_count, $pb->id];
            })
            ->take(self::LIMIT)
            ->values();

        return $this->json(['data' => $ranked->map(fn (array $row): array => $this->present(
            $row[0],
            $row[1],
            collect($trades)->first(fn (string $trade): bool => in_array($trade, $row[0]->specialties ?? [], true)) ?? $trades[0],
            $refusals[$row[0]->user_id] ?? null,
        ))->all()]);
    }

    /**
     * TCK-3375 — le dernier refus de cette demande par compte, lu à l'entrée d'audit que
     * {@see MaintenanceRequestService::decline()} écrit. Le motif n'est pas servi : il reste à l'historique.
     *
     * @return array<int, Carbon>
     */
    private function refusals(MaintenanceRequest $maintenanceRequest): array
    {
        return Activity::query()
            ->where('subject_type', $maintenanceRequest->getMorphClass())
            ->where('subject_id', $maintenanceRequest->getKey())
            ->where('event', 'maintenance.declined')
            ->where('causer_type', (new User)->getMorphClass())
            ->orderBy('created_at')
            ->get(['id', 'causer_id', 'created_at'])
            ->mapWithKeys(fn (Activity $refusal): array => [(int) $refusal->causer_id => $refusal->created_at])
            ->all();
    }

    /** @return array<string, mixed> */
    private function present(ServiceProviderProfile $profile, ?string $zone, string $trade, ?Carbon $declinedAt): array
    {
        $phone = $profile->user?->phone;

        return [
            'id' => $profile->id,
            'user_id' => $profile->user_id,
            'name' => $profile->display_name,
            'phone' => filled($phone) ? $phone : (data_get($profile->metadata, 'phone') ?: null),
            'matching_trade' => $trade,
            'matching_zone' => $zone,
            'service_areas' => array_values($profile->service_areas ?? []),
            'average_rating' => $profile->average_rating !== null ? round((float) $profile->average_rating, 2) : null,
            'reviews_count' => (int) $profile->reviews_count,
            'completed_interventions_count' => (int) $profile->completed_interventions_count,
            'overdue_slots_count' => (int) $profile->overdue_slots_count,
            'declined_at' => $this->instant($declinedAt),
        ];
    }

    /** Casse (au-delà de l'ASCII), accents et espaces de bord ignorés : « Médina » = « medina ». */
    private function fold(?string $value): ?string
    {
        if ($value === null || trim($value) === '') {
            return null;
        }

        return Str::lower(Str::ascii(CaseInsensitive::fold(trim($value))));
    }
}
