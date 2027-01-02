<?php

namespace App\Http\Middleware;

use App\Support\MemoDeLecture;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * TCK-4104 (ADR-0177) — ouvre le {@see MemoDeLecture} le temps d'une lecture, et d'elle seule.
 */
class OuvrirLeMemoDeLecture
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->isMethodSafe()) {
            return $next($request);
        }

        MemoDeLecture::ouvrir();
        try {
            return $next($request);
        } finally {
            MemoDeLecture::fermer();
        }
    }
}
