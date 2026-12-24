<?php

namespace App\Jobs;

use App\Jobs\Concerns\AlertsOnFirstFailure;
use App\Jobs\Concerns\RunsOnLongQueue;
use App\Models\PropertyCalendarFeed;
use App\Services\Booking\PropertyCalendarSyncService;
use App\Support\Jobs\EchecsIsoles;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

/**
 * TCK-596 §3B (ADR-0041 §5) — la synchronisation horaire des flux iCal importés.
 *
 * Un flux en échec est compté par le service, jamais levé : une plateforme tierce en panne ne doit
 * pas empêcher les autres flux de passer. TCK-3342 (P282.01) — ce que le compte lui-même lèverait
 * (base, avis au bailleur) est rapporté ici, et la boucle continue. P282.08 (TCK-3500) — la
 * tâche finit alors en échec ; un flux compté en échec par le service ne la met pas en échec.
 */
class SyncPropertyCalendarFeedsJob implements ShouldQueue
{
    use AlertsOnFirstFailure, Dispatchable, InteractsWithQueue, Queueable, RunsOnLongQueue, SerializesModels;

    public $tries = 1;

    public $timeout = 540;

    public function __construct()
    {
        $this->onLongQueue();
    }

    public function handle(PropertyCalendarSyncService $sync): void
    {
        $echecs = new EchecsIsoles;

        PropertyCalendarFeed::query()
            // VERIF-596 passe 2 (n2) — ni bien archivé, ni vendu, ni qui n'est plus loué à la nuit.
            ->whereHas('property', fn ($property) => $property->withHostCalendar())
            ->chunkById(50, function ($feeds) use ($sync, $echecs): void {
                foreach ($feeds as $feed) {
                    $echecs->isoler(['property_calendar_feed_id' => (int) $feed->id], fn () => $sync->sync($feed));
                }
            });

        $echecs->relancerLePremier();
    }
}
