<?php

use App\Exceptions\ApiError;
use App\Exceptions\HttpErrorCode;
use App\Http\Middleware\AddRobotsTagOutsideProduction;
use App\Http\Middleware\EnforceImpersonationReadOnly;
use App\Http\Middleware\EnsureAgencyWritable;
use App\Http\Middleware\EnsureIdempotentWrite;
use App\Http\Middleware\EnsurePlatformAbility;
use App\Http\Middleware\EnsureSuperAdmin;
use App\Http\Middleware\ExposeOtpPreview;
use App\Http\Middleware\ForceJsonResponseMiddleware;
use App\Http\Middleware\JournalizeIncomingWebhook;
use App\Http\Middleware\MaintenanceMode;
use App\Http\Middleware\OuvrirLeMemoDeLecture;
use App\Http\Middleware\RefuserLeJsonIllisible;
use App\Http\Middleware\RequireRecentTwoFactor;
use App\Http\Middleware\RequireTwoFactor;
use App\Http\Middleware\ResolveActiveProfile;
use App\Http\Middleware\RestrictIpMiddleware;
use App\Http\Middleware\RetirerLOctetNul;
use App\Http\Middleware\SetLocaleMiddleware;
use App\Http\Middleware\ShareRequestLogContext;
use App\Http\Requests\Accounting\UpdateBankCsvMappingRequest;
use App\Http\Requests\UpsertWizardDraftRequest;
use App\Services\Pdf\EchecDuPilotePdf;
use App\Support\Logging\SafeExceptionContext;
use App\Support\TrustedProxyList;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Log;
use Spatie\LaravelPdf\Exceptions\CouldNotGeneratePdf;
use Spatie\MediaLibrary\MediaCollections\Exceptions\FileCannotBeAdded;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    // TCK-2952 (ADR-0129 § 4) — l'autorisation des canaux quitte le groupe `web` pour le préfixe `api` :
    // `POST /api/broadcasting/auth`, sous `auth:sanctum` et le groupe `api` (donc `ResolveActiveProfile` et
    // `EnforceImpersonationReadOnly`). Hors de `api/*`, le CORS de Laravel la rendait injoignable du navigateur.
    ->withBroadcasting(__DIR__.'/../routes/channels.php', ['prefix' => 'api', 'middleware' => ['api', 'auth:sanctum']])
    ->withMiddleware(function (Middleware $middleware): void {
        // Trust the upstream proxy that fronts the API (Next.js server actions,
        // load balancer, reverse proxy). Without this, every request appears to
        // come from the proxy's IP and rate limiters keyed on `Request::ip()`
        // become a single shared bucket for all visitors. Configure via the
        // `TRUSTED_PROXIES` env var as a comma-separated list of IPs/CIDRs
        // (e.g. `10.0.0.0/8,::1`). Defaults to loopback only — production must
        // pin it to the actual proxy address(es) before XFF can be honoured.
        //
        // TCK-853 (P37.06) — de ces mandataires, Laravel ne croit que l'IP, le schéma et le port :
        // `X-Forwarded-Host` et `-Prefix` changeraient l'hôte des URL que l'API rend (`url()`,
        // routes signées). `*` n'y vaut PAS « tous » : voir `TrustedProxyList`.
        $middleware->trustProxies(
            at: TrustedProxyList::fromEnvironment(),
            headers: Request::HEADER_X_FORWARDED_FOR | Request::HEADER_X_FORWARDED_PROTO | Request::HEADER_X_FORWARDED_PORT,
        );

        // TCK-3651 (P301.04) — l'octet nul, que PostgreSQL ne garde pas, retiré AVANT le trim et `''` → `null`.
        $middleware->prepend(RetirerLOctetNul::class);

        // TCK-574 — l'écriture d'un brouillon d'assistant échappe au trim et à la conversion
        // `''` → `null` : son `data` est opaque, et la reprise doit rendre la saisie telle
        // qu'elle a été laissée. Toutes les autres routes restent normalisées. Le détail, et le
        // troisième mécanisme neutralisé : `UpsertWizardDraftRequest`.
        $brouillon = fn (Request $request): bool => UpsertWizardDraftRequest::estEcritureDeBrouillon($request);
        // TCK-593 — de même pour le mapping CSV : sa tabulation et son espace sont des valeurs.
        $mappingCsv = fn (Request $request): bool => UpdateBankCsvMappingRequest::estEcritureDeMapping($request);
        $middleware->trimStrings(except: [$brouillon, $mappingCsv]);
        $middleware->convertEmptyStringsToNull(except: [$brouillon, $mappingCsv]);

        // TCK-926 (P34.05) — `X-Robots-Tag: noindex` sur toute réponse hors de la production
        // (origine d'`APP_URL`) : global, il couvre `api/*`, les routes `web` et les erreurs.
        $middleware->append(AddRobotsTagOutsideProduction::class);

        $middleware->api(prepend: [
            // TCK-620 (ADR-0060) — en tête : il voit la réponse finale de la requête.
            ExposeOtpPreview::class,
            ForceJsonResponseMiddleware::class,
            SetLocaleMiddleware::class,
            MaintenanceMode::class,
            // TCK-3655 (P301.07) — après la langue (son message) et la maintenance (503 d'abord).
            RefuserLeJsonIllisible::class,
        ]);
        // TCK-141/142 — résout le profil ACTIF de la requête (ADR-0004), devenu la seule
        // source du scope d'agence depuis que `users.agency_id` a été droppée.
        // Ordre : header `X-Profile-Id` / `?profile_id` → `X-Active-Profile-Hint` → cookie
        // `active_profile_id` → auto-bascule si l'utilisateur n'a de profils que dans UNE
        // agence → rien. Le profil se lit ensuite par `request()->activeProfile()`.
        // Placé en fin de groupe `api` pour que `$request->user()` soit déjà authentifié.
        //
        // Ce commentaire décrivait un verrouillage de `setPermissionsTeamId()` : le package
        // spatie est désinstallé depuis TCK-278 (ADR-0002), il n'y a plus de contexte
        // d'équipe à poser. Une première correction n'avait remplacé que sa moitié, laissant
        // la seconde orpheline — elle décrivait donc toujours une API supprimée.
        $middleware->api(append: [
            // TCK-4104 (ADR-0177) — le mémo des questions d'appartenance, ouvert pour les seules lectures.
            OuvrirLeMemoDeLecture::class,
            ResolveActiveProfile::class,
            // TCK-774 (P14.12) — `request_id`, agence et profil actifs dans le contexte des
            // journaux : après la résolution du profil.
            ShareRequestLogContext::class,
            // TCK-600 (ADR-0048) — une agence suspendue ne s'écrit plus sous son profil actif.
            EnsureAgencyWritable::class,
            // TCK-600 (ADR-0055) — une session d'impersonation lit, elle n'écrit jamais.
            EnforceImpersonationReadOnly::class,
            // TCK-589 — 2FA exigée (plateforme, admin et personnel d'agence sur les
            // familles protégées, réinitialisation par le support), puis step-up par
            // jeton sur les actions sensibles. Listes : `App\Support\Security\ProtectedActions`.
            RequireTwoFactor::class,
            RequireRecentTwoFactor::class,
        ]);
        // TCK-102 — alias the SMS webhook IP allowlist middleware.
        // TCK-144 — alias the super-admin gate for the /api/admin/* namespace.
        $middleware->alias([
            'restrict.ip' => RestrictIpMiddleware::class,
            'super-admin' => EnsureSuperAdmin::class,
            // TCK-602 (ADR-0051 §4) — le journal des webhooks entrants, après `throttle`.
            'webhook.journal' => JournalizeIncomingWebhook::class,
            // TCK-600 (ADR-0047) — le geste de console que sert une route de `/api/admin`.
            'platform-can' => EnsurePlatformAbility::class,
            // TCK-708 (P01.04) — les impressions sponsorisées, comptées une fois la réponse connue.
            // TCK-1396 (ADR-0072) — une écriture rejouée sous la même `Idempotency-Key`, après `throttle`.
            'idempotent' => EnsureIdempotentWrite::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(fn (Request $request) => $request->is('api/*') || $request->expectsJson());

        // TCK-588 (ADR-0032) — une erreur est un CODE et un message localisé dans la langue
        // négociée, jamais le message de l'exception : il exposait la classe d'un modèle
        // introuvable (« No query results for model [App\Models\Lease] 12 »), l'anglais du
        // framework (« This action is unauthorized. ») ou rien (« Error »). Une `ApiError`
        // (`abort_code()`) porte son code ; toute autre `HttpException` — policy, modèle
        // introuvable, `abort(403)` nu — devient `http.<statut>`. Une `QueryException` n'est pas
        // une `HttpException` : elle n'est pas interceptée ici.
        $exceptions->render(function (Throwable $e, Request $request) {
            if (! $request->is('api/*')) {
                return null;
            }

            // TCK-763 (P10.07) — un fichier que la médiathèque refuse (taille, type, collection)
            // est une erreur de la requête, pas du serveur : 422 et un code, sans le message de
            // Spatie, qui porte le chemin temporaire du fichier.
            if ($e instanceof FileCannotBeAdded) {
                $e = new ApiError(422, 'media.file_rejected');
            }

            // TCK-2811 — un échec du pilote PDF n'est jamais un 500 nu, sur AUCUNE route qui rend un PDF
            // (exports compris : leur `PdfBuilder` se rend à la conversion en réponse) : 503
            // `pdf.render_busy` + `Retry-After` pour une limite de débit, 502 `pdf.render_failed` sinon.
            // L'exception d'origine est rapportée comme toute autre. Détecteur unique : `EchecDuPilotePdf`.
            if ($e instanceof CouldNotGeneratePdf) {
                $e = EchecDuPilotePdf::versApi($e);
            }

            if ($e instanceof ApiError) {
                return new JsonResponse(
                    array_filter([
                        'code' => $e->errorCode,
                        'message' => $e->localizedMessage(),
                        'params' => $e->params,
                    ], fn ($value) => $value !== []) + $e->extra,
                    $e->getStatusCode(),
                    $e->getHeaders(),
                );
            }

            if ($e instanceof HttpExceptionInterface) {
                $code = HttpErrorCode::for($e->getStatusCode());
                // TCK-622 — un 429 du limiteur dit aussi QUAND réessayer : l'en-tête `Retry-After`
                // ne traverse pas les actions serveur du front, le corps si.
                $retryAfter = $e->getStatusCode() === 429 ? ($e->getHeaders()['Retry-After'] ?? null) : null;

                return new JsonResponse(
                    ['code' => $code, 'message' => __('errors.'.$code)]
                        + (is_numeric($retryAfter) ? ['retry_after' => (int) $retryAfter] : []),
                    $e->getStatusCode(),
                    $e->getHeaders(),
                );
            }

            return null;
        });

        // TCK-2356 (P14.07) — toute exception rapportée part aussi en une ligne JSON sur stdout
        // (canal `exceptions`), quel que soit `LOG_CHANNEL`. Enregistré AVANT le rapporteur des
        // `QueryException`, qui s'arrête (`stop()`) : après lui, elles n'y arriveraient jamais.
        // Ne s'arrête pas, lui : le rapport du canal par défaut suit (`query_exception` ou `exception`,
        // plus bas). Forme sûre (`SafeExceptionContext`),
        // plus la route en GABARIT — jamais l'URL, qui porte des jetons (`/pay/{token}`, signatures) —,
        // la méthode et l'utilisateur. Ni corps, ni en-tête, ni cookie. Un échec du journal ne
        // casse jamais la réponse qu'il décrit.
        $exceptions->report(function (Throwable $e): void {
            try {
                $route = request()->route();
                Log::channel('exceptions')->error('exception', SafeExceptionContext::of($e) + array_filter([
                    'method' => $route instanceof Route ? request()->method() : null,
                    'route' => $route instanceof Route ? $route->uri() : null,
                    'user_id' => Auth::id(),
                ], fn ($valeur) => $valeur !== null));
            } catch (Throwable) {
                // Rien : la sortie standard injoignable ne doit pas changer la réponse.
            }
        });

        // TCK-601 (ADR-0044 §2) — le rapport par défaut d'une `QueryException` écrit son message,
        // qui porte les valeurs liées et le `DETAIL` PostgreSQL : tout échec SQL de toute route ou
        // job journalisait ainsi ce que l'utilisateur avait saisi. Il est REMPLACÉ (`stop()`) par
        // la forme sûre : SQLSTATE, SQL à placeholders, nombre de valeurs, `fichier:ligne`.
        $exceptions->report(function (QueryException $e): void {
            Log::error('query_exception', SafeExceptionContext::of($e) + ['user_id' => Auth::id()]);
        })->stop();

        // TCK-613 (ADR-0044 §2) — le rapport par défaut de TOUTE autre exception est remplacé de même :
        // le framework écrivait `getMessage()` sur le canal par défaut, et un refus SMTP y recopiait
        // l'adresse refusée (sonde P7 de verif-601). Enregistré EN DERNIER : il ne court-circuite ni le
        // canal `exceptions` ni la forme SQL ci-dessus. `dontReport` reste respecté — le framework le
        // juge avant tout rapporteur. Ni le message, ni `context()` de l'exception, ni l'objet lui-même.
        $exceptions->report(function (Throwable $e): void {
            Log::error('exception', SafeExceptionContext::of($e) + ['user_id' => Auth::id()]);
        })->stop();
    })->create();
