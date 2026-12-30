<?php

namespace App\Services\Booking;

use App\Models\Booking;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Lease;
use App\Models\Property;
use App\Models\PropertyUnavailability;
use App\Services\Agency\FermetureDemandee;
use App\Services\Lease\BauxEnCours;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;

/**
 * TCK-596 — un bien est-il libre sur [début, fin) ? Intervalle SEMI-OUVERT partout : la nuit du
 * départ n'est pas occupée, deux séjours bout à bout ne se chevauchent pas.
 *
 * `BookingService::assertNoOverlap` comparait en bornes fermées (`start <= fin AND end >= début`) :
 * un séjour qui arrive le jour du départ d'un autre était refusé à la confirmation. Et rien ne
 * vérifiait à la DEMANDE : une demande sur des nuits déjà confirmées était créée (201).
 *
 * ⚠ L'appelant tient le verrou de la ligne `properties` (piège PostgreSQL n° 2 : jamais
 * `lockForUpdate()` sur un agrégat) : c'est lui qui sérialise deux confirmations concurrentes.
 */
class PropertyAvailabilityService
{
    public function assertAvailable(
        Property|int $property,
        CarbonInterface|string|null $start,
        CarbonInterface|string|null $end,
        ?Booking $ignore = null,
    ): void {
        $refus = $this->refus($property, $start, $end, $ignore);
        if ($refus !== null) {
            abort_code(422, $refus);
        }
    }

    /**
     * TCK-3007 — le refus que {@see self::assertAvailable()} lèverait, sans le lever : la fiche en tire
     * `abilities.confirm` (`GestesDeLaReservation::conflitALaConfirmation`), l'écriture le rejuge sous
     * verrou. `null` : libre.
     */
    public function refus(
        Property|int $property,
        CarbonInterface|string|null $start,
        CarbonInterface|string|null $end,
        ?Booking $ignore = null,
    ): ?string {
        if ($start === null || $end === null) {
            return null;
        }

        $propertyId = $property instanceof Property ? $property->id : $property;
        $start = Carbon::parse($start);
        $end = Carbon::parse($end);

        if ($this->confirmedOverlapExists($propertyId, $start, $end, $ignore)) {
            return 'booking.dates_overlap';
        }

        // TCK-596 §3B (ADR-0041) — une nuit bloquée, à la main ou par un flux importé.
        if ($this->unavailabilityOverlapExists($propertyId, $start, $end)) {
            return 'booking.dates_unavailable';
        }

        // TCK-3606 (P300.03) — un bail en cours. Pour un SÉJOUR seul : le bail d'une candidature se juge par
        // `BookingService::bauxQuiOccupent()`, qui excepte celui du candidat (TCK-2747).
        $nature = $ignore?->kind ?? BookingKind::forProperty($property instanceof Property ? $property : Property::query()->findOrFail($propertyId));

        if ($nature !== BookingKind::Stay) {
            return null;
        }

        return BauxEnCours::surLesNuits($propertyId, $start, $end)->exists()
            // TCK-3734 — une demande NEUVE : un séjour déjà pris (`$ignore`) se confirme encore.
            || ($ignore === null && $this->premiereNuitFermee($propertyId)?->lt($end->copy()->startOfDay()) === true)
            ? 'booking.dates_unavailable'
            : null;
    }

    /**
     * TCK-3734 (ADR-0048, amendement du 2026-12-25) — la première nuit où l'agence du bien serait fermée, si
     * l'effacement déjà demandé va à son terme ({@see FermetureDemandee}). Rendue comme une nuit occupée, sans raison.
     */
    private function premiereNuitFermee(int $propertyId): ?CarbonInterface
    {
        $agence = Property::withTrashed()->whereKey($propertyId)->value('agency_id');

        return app(FermetureDemandee::class)->de($agence !== null ? (int) $agence : null)?->startOfDay();
    }

    /**
     * La réservation confirmée qui chevauche `[start, end)`, s'il y en a une — pour refuser un
     * blocage manuel et marquer un événement importé en conflit.
     */
    public function confirmedOverlap(int $propertyId, CarbonInterface $start, CarbonInterface $end): ?Booking
    {
        return $this->confirmedOverlapQuery($propertyId, $start, $end, null)->orderBy('start_date')->first();
    }

    /**
     * TCK-596 §3B — les plages occupées de `[from, to)`, fusionnées, sans rien qui dise pourquoi :
     * réservations confirmées, indisponibilités (manuelles et importées) et, pour un bien loué à la nuit, baux en cours
     * (TCK-3606) confondus, et les nuits d'après une fermeture demandée (TCK-3734). Un bail sans fin s'arrête à `$to`.
     *
     * @return list<array{start: string, end: string}>
     */
    public function occupiedRanges(Property $property, CarbonInterface $from, CarbonInterface $to): array
    {
        $sejour = BookingKind::forProperty($property) === BookingKind::Stay;
        $fermeture = $sejour ? $this->premiereNuitFermee($property->id) : null;

        $ranges = $this->confirmedOverlapQuery($property->id, $from, $to, null)
            ->get(['start_date', 'end_date'])
            ->map(fn (Booking $b): array => [$b->start_date->toDateString(), $b->end_date->toDateString()])
            ->concat(
                PropertyUnavailability::query()
                    ->where('property_id', $property->id)
                    ->where('starts_on', '<', $to->toDateString())
                    ->where('ends_on', '>', $from->toDateString())
                    ->get(['starts_on', 'ends_on'])
                    ->map(fn (PropertyUnavailability $u): array => [$u->starts_on->toDateString(), $u->ends_on->toDateString()])
            )
            ->concat(! $sejour ? [] : BauxEnCours::surLesNuits($property->id, $from, $to)
                ->get(['id', 'status', 'start_date', 'end_date', 'early_termination_effective_date'])
                ->map(fn (Lease $bail): array => [
                    $bail->start_date->toDateString(),
                    BauxEnCours::finEffective($bail)?->addDay()->toDateString() ?? $to->toDateString(),
                ]))
            ->concat($fermeture !== null && $fermeture->lt($to)
                ? [[max($fermeture->toDateString(), $from->toDateString()), $to->toDateString()]]
                : [])
            ->sortBy(fn (array $r): string => $r[0])
            ->values();

        $merged = [];
        foreach ($ranges as [$start, $end]) {
            $last = count($merged) - 1;
            if ($last >= 0 && $start <= $merged[$last]['end']) {
                $merged[$last]['end'] = max($merged[$last]['end'], $end);

                continue;
            }
            $merged[] = ['start' => $start, 'end' => $end];
        }

        return $merged;
    }

    private function unavailabilityOverlapExists(int $propertyId, CarbonInterface $start, CarbonInterface $end): bool
    {
        return PropertyUnavailability::query()
            ->where('property_id', $propertyId)
            ->where('starts_on', '<', $end->toDateString())
            ->where('ends_on', '>', $start->toDateString())
            ->exists();
    }

    private function confirmedOverlapExists(int $propertyId, CarbonInterface $start, CarbonInterface $end, ?Booking $ignore): bool
    {
        return $this->confirmedOverlapQuery($propertyId, $start, $end, $ignore)->exists();
    }

    /** @return Builder<Booking> */
    private function confirmedOverlapQuery(int $propertyId, CarbonInterface $start, CarbonInterface $end, ?Booking $ignore)
    {
        return Booking::query()
            ->where('property_id', $propertyId)
            ->when($ignore !== null, fn ($q) => $q->whereKeyNot($ignore->getKey()))
            ->where('status', BookingStatus::Confirmed)
            // TCK-2579 (ADR-0102 §3) — seul un SÉJOUR occupe des nuits. Une candidature confirmée
            // (même datée, comme celles du tunnel public) ou une offre n'en bloque aucune : leur
            // engagement est le bail ou la vente, pas le calendrier.
            ->where('kind', BookingKind::Stay->value)
            ->whereNotNull('start_date')
            ->whereNotNull('end_date')
            ->where('start_date', '<', $end->toDateString())
            ->where('end_date', '>', $start->toDateString());
    }
}
