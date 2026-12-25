<?php

namespace App\Http\Middleware;

use App\Support\OctetNul;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\InputBag;
use Symfony\Component\HttpFoundation\ParameterBag;
use Symfony\Component\HttpFoundation\Response;

/**
 * P301.04 (TCK-3651) — retire l'octet nul de toute entrée, brouillons d'assistant compris : {@see OctetNul}.
 *
 * Deux exceptions. Un MOT DE PASSE n'est pas réparé en silence : `MotDePasseSansOctetNul` le refuse en 422. Un
 * WEBHOOK est laissé tel quel, sa signature porte sur ce qui a été reçu ; ses lecteurs nettoient ce qu'ils gardent.
 * Le chemin en décide, et non `webhook.journal` : ce middleware est global, la route n'est pas encore résolue.
 */
class RetirerLOctetNul
{
    private const MOTS_DE_PASSE = ['password', 'password_confirmation', 'current_password'];

    public function handle(Request $request, Closure $next): Response
    {
        if (! self::estUnWebhook($request)) {
            $this->nettoyer($request->query);
            $corps = $request->isJson() ? $request->json() : $request->request;
            if ($corps !== $request->query) {
                $this->nettoyer($corps);
            }
        }

        return $next($request);
    }

    public static function estUnWebhook(Request $request): bool
    {
        return $request->is('api/webhooks/*', trim((string) config('lemon-squeezy.path'), '/').'/webhook');
    }

    private function nettoyer(ParameterBag|InputBag $sac): void
    {
        $recu = $sac->all();
        $motsDePasse = array_intersect_key($recu, array_flip(self::MOTS_DE_PASSE));
        $propre = array_replace(OctetNul::retirer($recu), $motsDePasse);

        if ($propre !== $recu) {
            $sac->replace($propre);
        }
    }
}
