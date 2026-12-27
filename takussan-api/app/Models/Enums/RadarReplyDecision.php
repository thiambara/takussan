<?php

namespace App\Models\Enums;

/** TCK-3191 (ADR-0143 amendé le 2026-12-23) — ce que l'opérateur fait d'une réponse reçue après l'issue de son message. */
enum RadarReplyDecision: string
{
    /** « Lue, sans suite » : les envois reprennent. */
    case Read = 'read';

    /** « STOP » : la révocation de l'annonceur. */
    case Stop = 'stop';
}
