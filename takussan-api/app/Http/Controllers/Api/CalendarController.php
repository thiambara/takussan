<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\IndexCalendarRequest;
use App\Services\Calendar\CalendarEventCollector;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;

/**
 * TCK-072 — Agrégateur calendrier ; TCK-591 — cinq types (réservations, visites, tâches, échéances
 * de bail, interventions), filtre « Mes rendez-vous », fenêtre bornée.
 *
 * Le périmètre vit dans {@see CalendarEventCollector}, partagé avec le flux iCalendar (ADR-0034) :
 * il est jugé sur le prédicat « personnel de l'agence » et non plus sur `$user->agency_id`, qui
 * ouvrait l'agenda de toute l'agence à un bailleur.
 */
class CalendarController extends Controller
{
    public function __construct(
        private readonly CalendarEventCollector $collector,
    ) {}

    public function index(IndexCalendarRequest $request): JsonResponse
    {
        $user = $request->user();

        $validated = $request->validated();

        // L'agenda est celui de l'appelant : une agence nommée est toujours refusée, sans quoi un
        // membre de A sonderait l'agenda de B par `agency_id=B`.
        abort_code_if(array_key_exists('agency_id', $validated), 403, 'calendar.other_agency_forbidden');

        $events = $this->collector->collect(
            user: $user,
            staffAgencyId: CalendarEventCollector::agencyOf($request),
            start: Carbon::parse($validated['start_date']),
            end: Carbon::parse($validated['end_date']),
            types: collect($validated['types'] ?? CalendarEventCollector::DEFAULT_TYPES)->unique()->values()->all(),
            mine: (bool) ($validated['mine'] ?? false),
            propertyId: isset($validated['property_id']) ? (int) $validated['property_id'] : null,
            propertyIds: collect($validated['property_ids'] ?? [])->filter()->map(fn ($id) => (int) $id)->values()->all(),
            asLandlord: (bool) ($validated['as_landlord'] ?? false),
        );

        return $this->json([
            'data' => $events,
        ]);
    }
}
