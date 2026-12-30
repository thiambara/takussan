<?php

namespace App\Support\Jobs;

use Closure;
use Illuminate\Support\Facades\Context;
use Throwable;

/**
 * TCK-3346 (P282.04) — les échecs d'un balayage planifié : chaque élément est joué à part, son échec
 * est rapporté, et la boucle continue. À la fin, l'appelant se met lui-même en échec, par
 * {@see relancerLePremier()} (un job) ou par {@see nombre()} (une commande) : sans cela, un passage
 * incomplet se lirait réussi.
 *
 * L'objet en cause passe par le contexte de journal, que Laravel ajoute à chaque ligne écrite pendant
 * le rapport : `SafeExceptionContext` ne recopie rien de l'exception qui puisse le porter (ADR-0044 § 2).
 * N'y mettre que des identifiants.
 */
final class EchecsIsoles
{
    private ?Throwable $premier = null;

    private int $nombre = 0;

    /**
     * @param  array<string, int|string>  $objet  l'identifiant de l'élément, `['property_visit_id' => 12]`
     * @return bool vrai si le geste a abouti
     */
    public function isoler(array $objet, Closure $geste): bool
    {
        try {
            $geste();

            return true;
        } catch (Throwable $e) {
            $this->premier ??= $e;
            $this->nombre++;
            Context::scope(fn () => report($e), $objet);

            return false;
        }
    }

    public function nombre(): int
    {
        return $this->nombre;
    }

    /** @throws Throwable */
    public function relancerLePremier(): void
    {
        if ($this->premier !== null) {
            throw $this->premier;
        }
    }
}
