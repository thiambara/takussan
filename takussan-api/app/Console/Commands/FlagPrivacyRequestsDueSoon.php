<?php

namespace App\Console\Commands;

use App\Http\Resources\Bases\BaseResource;
use App\Models\PrivacyRequest;
use Illuminate\Console\Command;
use Spatie\Activitylog\Models\Activity;

/**
 * TCK-3081 (audit 09, décision 6a) — une demande de droits n'atteint jamais son échéance sans qu'on l'ait vue venir :
 * chaque demande OUVERTE à 3 jours ou moins de son échéance (et pas encore en retard) écrit UNE fois l'activité
 * `privacy_request_due_soon`, que les règles d'alerte actives portent jusqu'au journal des alertes (TCK-3034).
 *
 * Idempotente par l'existence de l'activité pour ce sujet et cet événement : un second passage n'écrit rien, et une
 * demande rouverte puis à nouveau proche ne réalerte pas (tranché à la rédaction du ticket).
 *
 * Les propriétés : le type et l'échéance — jamais le nom ni le contact du demandeur (le journal se lit plus
 * largement que le registre).
 */
class FlagPrivacyRequestsDueSoon extends Command
{
    public const EVENT = 'privacy_request_due_soon';

    public const DAYS = 3;

    protected $signature = 'privacy:flag-due-soon';

    protected $description = 'Signale une fois chaque demande de droits ouverte à 3 jours ou moins de son échéance.';

    public function handle(): int
    {
        $deja = Activity::query()
            ->where('event', self::EVENT)
            ->where('subject_type', (new PrivacyRequest)->getMorphClass())
            ->select('subject_id');

        $signalees = 0;
        PrivacyRequest::query()
            ->dueWithin(self::DAYS)
            ->whereNotIn('id', $deja)
            ->orderBy('due_at')
            ->orderBy('id')
            ->each(function (PrivacyRequest $demande) use (&$signalees): void {
                if (($demande->daysLeft() ?? -1) < 0) {
                    return; // déjà en retard : la file du registre (`overdue`) la porte, pas l'alerte « proche ».
                }

                activity(PrivacyRequest::LOG_NAME)
                    ->performedOn($demande)
                    ->withProperties([
                        'type' => $demande->type?->value,
                        'due_at' => BaseResource::instantOnWire($demande->due_at),
                    ])
                    ->event(self::EVENT)
                    ->log(self::EVENT);
                $signalees++;
            });

        $this->info("{$signalees} demande(s) signalée(s).");

        return self::SUCCESS;
    }
}
