<?php

namespace App\Http\Middleware;

use App\Services\Webhooks\CorpsDeWebhook;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * P301.07 (TCK-3655) — 400 `request.body_unreadable` pour un corps annoncé en JSON qui ne se décode pas. Laravel en rend
 * une entrée vide, et la validation disait absents des champs que la personne avait remplis.
 *
 * Pas les webhooks : leur signature se juge d'abord, puis `CorpsDeWebhook` leur rend 500 (P301.02).
 */
class RefuserLeJsonIllisible
{
    public function handle(Request $request, Closure $next): Response
    {
        abort_code_if(! RetirerLOctetNul::estUnWebhook($request) && CorpsDeWebhook::estIllisible($request), 400, 'request.body_unreadable');

        return $next($request);
    }
}
