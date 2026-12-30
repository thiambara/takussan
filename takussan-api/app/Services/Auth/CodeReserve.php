<?php

namespace App\Services\Auth;

use Closure;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * TCK-3630 (ADR-0033, amendement du 2026-12-25) — un code JUSTE, retenu le temps du geste qu'il ouvre et pas encore
 * consommé. Vérifier et consommer sont deux temps : le geste réussi le consomme, un refus ou une erreur le rend.
 *
 * L'usage unique tient par la réserve elle-même ({@see PhoneVerificationService::reserveCodeFor()}, un `add` atomique du
 * cache) : tant qu'elle est tenue, une seconde demande avec le même code est refusée comme un code faux.
 */
final class CodeReserve
{
    /**
     * @param  Closure(): void  $consommer
     * @param  Closure(): void  $rendre
     * @param  Closure(): void  $compterUnEssai
     */
    public function __construct(
        private readonly Closure $consommer,
        private readonly Closure $rendre,
        private readonly Closure $compterUnEssai,
    ) {}

    /** Le geste a réussi : le code meurt à la validation de la transaction en cours (tout de suite sans transaction), et se rend si elle est défaite. */
    public function consommerAuSucces(): void
    {
        DB::afterRollBack($this->rendre);
        DB::afterCommit($this->consommer);
    }

    public function consommer(): void
    {
        ($this->consommer)();
    }

    /** Le geste n'a pas eu lieu : le même code sert encore. */
    public function rendre(): void
    {
        ($this->rendre)();
    }

    /** Un second facteur faux : un essai de moins sur ce code (cinq l'invalident), puis il se rend. */
    public function refuser(): void
    {
        ($this->compterUnEssai)();
        ($this->rendre)();
    }

    /**
     * Joue `$geste` sous la réserve : réussi, le code est consommé ; en erreur, il est rendu et l'erreur remonte.
     *
     * @template T
     *
     * @param  Closure(): T  $geste
     * @return T
     */
    public function pendant(Closure $geste): mixed
    {
        try {
            $resultat = $geste();
        } catch (Throwable $e) {
            $this->rendre();

            throw $e;
        }
        $this->consommerAuSucces();

        return $resultat;
    }
}
