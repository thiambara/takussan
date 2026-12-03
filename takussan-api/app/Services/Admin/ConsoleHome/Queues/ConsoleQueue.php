<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Models\Enums\PlatformAbility;
use App\Models\User;
use App\Services\Admin\ConsoleHome\ConsoleHomeService;
use Carbon\CarbonInterface;

/**
 * TCK-3038 — une file de « À traiter » de l'accueil de la console : son geste, sa mesure.
 *
 * Le geste est DÉCLARÉ ici et JUGÉ une seule fois, par {@see ConsoleHomeService} :
 * une file dont le niveau ne porte pas le geste n'est pas mesurée, et n'apparaît pas dans `queues`. `null` = la file
 * relève du `super_admin` seul (sa page lit une route qui ne déclare aucun geste).
 *
 * Le compte est celui qu'on trouve en cliquant : la file reprend les filtres de la page de destination.
 */
interface ConsoleQueue
{
    /** La clé stable de la file sur le fil (`privacy_requests`, `kyc`…). */
    public function key(): string;

    /** Le geste qu'exige la page de la file ; `null` = `super_admin` seul. */
    public function ability(): ?PlatformAbility;

    public function measure(User $user, CarbonInterface $now): QueueMeasure;
}
