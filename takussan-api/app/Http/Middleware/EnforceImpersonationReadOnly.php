<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Services\Admin\ImpersonationService;
use App\Support\ImpersonationContext;
use App\Support\Security\ProtectedActions;
use Closure;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Response;

/**
 * TCK-600 (ADR-0055 §3) — une session d'impersonation LIT, elle n'écrit jamais.
 *
 * Groupe `api`, après `ResolveActiveProfile`. Quand le jeton de la requête appartient à une session
 * ouverte, lie {@see ImpersonationContext} (lu par `App\Models\Activity::creating`) puis refuse en
 * **403 `impersonation.read_only`** :
 *  - toute méthode autre que `GET` / `HEAD` / `OPTIONS` — aucune écriture permise ;
 *  - les lectures nommées par l'ADR : `/api/admin/*` entier, les téléchargements d'export, toute la
 *    famille 2FA (codes de secours, et le QR de la graine TOTP en cours d'enrôlement ou de
 *    renouvellement — verif-600 M1), les liens de partage d'un document (leur `token` ouvre le
 *    fichier sans session, bien après les 15 minutes), et toute action de la liste step-up (le jeton
 *    n'a jamais de confirmation 2FA : `RequireRecentTwoFactor` les refuserait aussi, mais ce
 *    refus-ci ne dépend pas de cet autre).
 *
 * Relevé des autres lectures GET (verif-600 M1) : `auth/sessions` ne rend ni jeton ni secret (noms,
 * dates), `me/calendar-feed` ne rend pas le lien `.ics` (seule sa création le rend, en POST),
 * `integrations` cache `credentials`, `invitations` ne rend pas son `token`.
 *
 * Le contexte est remis à zéro en entrée ET en sortie : un singleton de portée n'est vidé qu'entre
 * deux jobs ou sous Octane, jamais entre deux requêtes d'un même processus.
 */
class EnforceImpersonationReadOnly
{
    /**
     * CONSIGNE (verif-600 m-D) : toute route GET qui rend un SECRET DURABLE — un jeton, une URL
     * secrète, une graine, un lien qui ouvre sans session — ou une PIÈCE D'IDENTITÉ entre ici, le
     * jour où elle est créée.
     * La session repart avec ce qu'elle a lu bien après ses 15 minutes (ADR-0055 §3).
     *
     * TCK-920 (P23.06) — `tests/Feature/Admin/Platform/ImpersonationReadSweepTest` lit chaque route
     * GET dont il sait remplir les paramètres, sous une session ouverte sur une cible garnie, et
     * rougit sur un numéro de pièce, une pièce de profil, un `token` ou une URL signée qui survit à
     * la session. Il ne voit ni les routes à paramètre non rempli, ni un secret sans ces marqueurs
     * (codes de secours, QR) : la consigne reste la première garde.
     */
    public const REFUSED_READS = [
        'api/admin',
        'api/admin/*',
        'api/me/data-exports*',
        // TCK-2770 — l'archive d'un dossier du coffre : un téléchargement en masse, de la famille des exports.
        // L'opérateur lit encore chaque document, un par un.
        'api/me/document-vault/archive',
        // TCK-2812 — l'archive préparée : son état (le lien signé) et son téléchargement.
        'api/me/document-vault/archives',
        'api/me/document-vault/archives/*',
        'api/data-exports/*',
        'api/export/*',
        // TCK-3170 (P264.02) — le fichier gardé d'un export (ADR-0115). La liste `api/me/exports` reste lisible.
        'api/me/exports/*',
        'api/activity-logs/export*',
        // TCK-3322 (P276.08) — les exports de RAPPORT : le relevé d'un bailleur en CSV, la balance âgée de l'agence en
        // PDF. Le relevé en PDF reste lisible, comme chaque document du coffre.
        'api/owner-statements/csv',
        'api/agencies/*/finance/aging.pdf',
        'api/auth/two-factor*',
        'api/documents/*/share-links*',
        // TCK-293 (ADR-0046) — l'URL de webhook porte le jeton qui route les paiements de l'agence.
        'api/integrations/*/webhook-endpoint',
        // verif-600 passe 4 — une PIÈCE D'IDENTITÉ. Tout opérateur qui peut impersonner la lit déjà
        // par `/api/admin/kyc`, sous son nom : la voie par la cible n'ajoute qu'une lecture prêtée.
        'api/kyc/documents/*',
    ];

    public function __construct(
        private readonly ImpersonationContext $context,
        private readonly ImpersonationService $impersonation,
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        $this->context->clear();

        $token = $this->impersonationToken($request);
        if ($token === null) {
            return $next($request);
        }

        $session = $this->impersonation->openSessionForToken($token);
        if ($session !== null) {
            $this->context->bind((int) $session->id, (int) $session->impersonator_id);
        }

        $action = $request->route()?->getActionName();
        if (! $request->isMethodSafe()
            || $request->is(...self::REFUSED_READS)
            || ProtectedActions::requiresStepUp($action)
            || ProtectedActions::requiresStepUpForPlatform($action)) {
            abort_code(403, 'impersonation.read_only');
        }

        return $next($request);
    }

    public function terminate(Request $request, Response $response): void
    {
        $this->context->clear();
    }

    private function impersonationToken(Request $request): ?PersonalAccessToken
    {
        if ($request->bearerToken() === null) {
            return null;
        }

        $user = $request->user('sanctum');
        $token = $user instanceof User ? $user->currentAccessToken() : null;

        return $token instanceof PersonalAccessToken && ImpersonationService::isImpersonationToken($token)
            ? $token
            : null;
    }
}
