<?php

namespace App\Models\Enums;

/** TCK-3908 (P334.04, ADR-0044 amendé le 2026-12-26) — qui a décidé l'effacement d'un compte. */
enum AccountDeletionOrigin: string
{
    /** La personne, pour son propre compte. */
    case User = 'user';

    /** La plateforme, par la console. */
    case Platform = 'platform';
}
