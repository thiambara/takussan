<?php

namespace App\Services\Admin;

use App\Exceptions\ApiError;
use App\Http\Middleware\MaintenanceMode;
use App\Http\Resources\Bases\BaseResource;
use App\Models\MaintenanceWindow;
use App\Models\User;
use App\Services\Auth\PhoneLoginService;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;

class MaintenanceService
{
    private const CACHE_KEY = 'maintenance.status';

    /** TCK-218 — la durée des copies du statut, dans le cache comme dans `max-age`. */
    private const CACHE_SECONDS = 60;

    /**
     * TCK-3458 (P294.10) — le cache garde la fenêtre et ses dates ; ce qu'on en dit se calcule à `$now`. Gardé tout
     * fait, le verdict restait celui d'avant le début ou la fin de la fenêtre pendant une minute.
     *
     * @return array{active: bool, show_banner: bool, window: array<string,mixed>|null, generated_at: ?string}
     */
    public function status(?CarbonInterface $now = null): array
    {
        $now ??= now();
        $window = $this->cachedWindow();
        if ($window !== null && Carbon::parse($window['ends_at']) <= $now) {
            $window = null;
        }

        return [
            'active' => $window !== null && Carbon::parse($window['starts_at']) <= $now,
            'show_banner' => $window !== null && $this->bannerFrom($window) <= $now,
            'window' => $window,
            'generated_at' => BaseResource::instantOnWire($now),
        ];
    }

    /** Les secondes pendant lesquelles un statut lu à `$now` reste juste, {@see self::CACHE_SECONDS} au plus. */
    public function statusMaxAge(CarbonInterface $now): int
    {
        $window = $this->cachedWindow();
        if ($window === null) {
            return self::CACHE_SECONDS;
        }

        $maxAge = self::CACHE_SECONDS;
        foreach ([$this->bannerFrom($window), Carbon::parse($window['starts_at']), Carbon::parse($window['ends_at'])] as $change) {
            if ($change > $now) {
                $maxAge = min($maxAge, (int) $now->diffInSeconds($change));
            }
        }

        return $maxAge;
    }

    /** @return array<string,mixed>|null */
    private function cachedWindow(): ?array
    {
        // Rangée dans un tableau : `Cache::remember` ne garde pas un `null`, et l'absence de fenêtre est le cas courant.
        return Cache::remember(self::CACHE_KEY, now()->addSeconds(self::CACHE_SECONDS), function (): array {
            $window = $this->activeOrScheduledWindow();

            return ['window' => $window ? $this->payload($window) : null];
        })['window'];
    }

    /** @param  array<string,mixed>  $window */
    private function bannerFrom(array $window): CarbonInterface
    {
        return Carbon::parse($window['starts_at'])->subMinutes($window['banner_lead_minutes']);
    }

    /**
     * @param  array<string,mixed>  $payload
     * @return array<string,mixed>
     */
    public function schedule(array $payload, User $actor): array
    {
        MaintenanceWindow::query()
            ->whereNull('cancelled_at')
            ->where('ends_at', '>', now())
            ->update(['cancelled_at' => now(), 'cancelled_by_id' => $actor->id]);

        $window = MaintenanceWindow::create([
            'starts_at' => $payload['starts_at'],
            'ends_at' => $payload['ends_at'],
            'mode' => $payload['mode'],
            'severity' => $payload['severity'],
            'messages' => $payload['messages'],
            'banner_lead_minutes' => $payload['banner_lead_minutes'] ?? 30,
            'created_by_id' => $actor->id,
        ]);

        Cache::forget(self::CACHE_KEY);

        activity('Admin')
            ->causedBy($actor)
            ->performedOn($window)
            ->withProperties(['window_id' => $window->id, 'mode' => $window->mode, 'starts_at' => BaseResource::instantOnWire($window->starts_at), 'ends_at' => BaseResource::instantOnWire($window->ends_at)])
            ->event('super_admin_maintenance_scheduled')
            ->log('Fenêtre de maintenance programmée');

        return $this->status();
    }

    /**
     * @return array<string,mixed>
     */
    public function cancel(User $actor): array
    {
        $window = $this->activeOrScheduledWindow();
        if ($window) {
            $window->forceFill(['cancelled_at' => now(), 'cancelled_by_id' => $actor->id])->save();

            activity('Admin')
                ->causedBy($actor)
                ->performedOn($window)
                ->withProperties(['window_id' => $window->id])
                ->event('super_admin_maintenance_cancelled')
                ->log('Fenêtre de maintenance annulée');
        }

        Cache::forget(self::CACHE_KEY);

        return $this->status();
    }

    /** TCK-3074 — le nombre de fenêtres passées que la console relit. */
    public const HISTORY_LIMIT = 10;

    /**
     * TCK-3074 — ce que la console seule lit, jamais mis en cache (l'auteur et l'histoire changent au geste) :
     *  · `current` : la fenêtre en cours ou programmée, avec son état, le début du bandeau et son auteur ;
     *  · `history` : les {@see self::HISTORY_LIMIT} dernières fenêtres terminées ou annulées, la plus récente
     *    (par début) d'abord, avec leur issue — `completed`, `cancelled` (annulée après son début : terminée plus tôt),
     *    `cancelled_before_start` (annulée, ou remplacée par `schedule()`, avant son début).
     *
     * @return array{current: array<string,mixed>|null, history: list<array<string,mixed>>}
     */
    public function consoleView(): array
    {
        $now = now();
        $window = MaintenanceWindow::query()
            ->with('createdBy:id,first_name,last_name,username')
            ->whereNull('cancelled_at')
            ->where('ends_at', '>', $now)
            ->latest('starts_at')
            ->first();

        $history = MaintenanceWindow::query()
            ->with(['createdBy:id,first_name,last_name,username', 'cancelledBy:id,first_name,last_name,username'])
            ->where(fn ($q) => $q->whereNotNull('cancelled_at')->orWhere('ends_at', '<=', $now))
            ->orderByDesc('starts_at')
            ->orderByDesc('id')
            ->limit(self::HISTORY_LIMIT)
            ->get();

        return [
            'current' => $window ? [
                ...$this->payload($window),
                'state' => $window->starts_at <= $now ? 'active' : 'scheduled',
                'banner_from' => BaseResource::instantOnWire($window->starts_at->copy()->subMinutes($window->banner_lead_minutes)),
                'messages' => ['fr' => $window->messages['fr'] ?? '', 'en' => $window->messages['en'] ?? null],
                'created_by' => $this->author($window->createdBy),
                'created_at' => BaseResource::instantOnWire($window->created_at),
            ] : null,
            'history' => $history->map(fn (MaintenanceWindow $w) => [
                'id' => $w->id,
                'starts_at' => BaseResource::instantOnWire($w->starts_at),
                'ends_at' => BaseResource::instantOnWire($w->ends_at),
                'mode' => $w->mode,
                'created_by' => $this->author($w->createdBy),
                'outcome' => $w->cancelled_at === null
                    ? 'completed'
                    : ($w->cancelled_at < $w->starts_at ? 'cancelled_before_start' : 'cancelled'),
                'cancelled_by' => $this->author($w->cancelledBy),
                'cancelled_at' => BaseResource::instantOnWire($w->cancelled_at),
            ])->values()->all(),
        ];
    }

    /** @return array{id: int, name: string}|null */
    private function author(?User $user): ?array
    {
        return $user ? ['id' => $user->id, 'name' => $user->nameWithoutContact()] : null;
    }

    /**
     * P98.09 (TCK-1174) — la connexion et `GET /auth/me` échappent à la fenêtre : l'opérateur qui
     * doit la lever se connecte, et la console, qui lit `/auth/me` avant de se rendre, se charge
     * (TCK-218 : un super-admin garde l'accès en `down`). Le reste d'`api/auth/*` reste bloqué.
     *
     * P276.01 (TCK-3312) — le step-up aussi : lever la fenêtre exige un second facteur de moins de 10 minutes. Ce que
     * la console appelle hors d'`api/admin` est relevé par `console-pendant-une-maintenance.test.ts` (front), qui lit
     * cette liste.
     *
     * P294.07 (TCK-3498) — se déconnecter aussi : refusé, le geste laissait vivre un jeton que la personne croyait
     * fermé, puisque le front efface son cookie dans tous les cas.
     */
    private const AUTH_EXEMPT = ['POST api/auth/login', 'GET api/auth/me', 'POST api/auth/two-factor/step-up', 'POST api/auth/logout'];

    /** P294.07 — fermer une de ses autres sessions (un appareil perdu) : cette route exacte, pas sa famille. */
    private const SESSION_REVOCATION = '#^DELETE api/auth/sessions/[0-9]{1,18}$#D';

    /**
     * P294.08 (TCK-3526, ADR-0147, points 5 et 6) — en lecture seule, et seulement là : l'entrée d'un compte existant, par
     * téléphone et par le second facteur d'un compte social (un numéro sans compte n'en ouvre pas,
     * {@see PhoneLoginService::authenticate()}), puis les lectures faites en `POST`.
     */
    private const READ_ONLY_OPEN = [
        'POST api/auth/phone/request-code',
        'POST api/auth/phone/verify-code',
        'POST api/auth/oauth/2fa',
        'POST api/broadcasting/auth',
    ];

    /** P294.08 — ouvrir un document partagé : cette route exacte, pas son téléchargement, qui se compte. */
    private const SHARED_DOCUMENT = '#^POST api/share/[^/]+$#D';

    /** Les appels des fournisseurs : un paiement confirmé, un message remis. Aucun n'est une écriture d'utilisateur. */
    private const WEBHOOKS = 'api/webhooks/';

    /**
     * P276.05 (TCK-3320) — en lecture seule, un webhook se traite comme d'ordinaire : le locataire a payé, refuser la
     * nouvelle ne ferait que la perdre. En arrêt complet il est refusé, mais après son écriture au journal
     * ({@see MaintenanceMode}).
     */
    public function shouldBlock(string $method, string $path): bool
    {
        if ($path === 'api/maintenance/status' || str_starts_with($path, 'api/admin')) {
            return false;
        }

        $route = strtoupper($method).' '.$path;
        if (in_array($route, self::AUTH_EXEMPT, true) || preg_match(self::SESSION_REVOCATION, $route) === 1) {
            return false;
        }

        $window = $this->activeWindow();
        if (! $window) {
            return false;
        }

        if ($window->mode === 'down') {
            return true;
        }

        return $window->mode === 'read_only'
            && in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'], true)
            && ! str_starts_with($path, self::WEBHOOKS)
            && ! in_array($route, self::READ_ONLY_OPEN, true)
            && preg_match(self::SHARED_DOCUMENT, $route) !== 1;
    }

    /** Le refus d'une fenêtre, le même pour un utilisateur et pour un fournisseur. */
    public function refusal(): ApiError
    {
        return (new ApiError(503, 'maintenance.in_progress'))->with(['maintenance' => $this->status()]);
    }

    private function activeWindow(): ?MaintenanceWindow
    {
        $now = now();

        return MaintenanceWindow::query()
            ->whereNull('cancelled_at')
            ->where('starts_at', '<=', $now)
            ->where('ends_at', '>', $now)
            ->latest('starts_at')
            ->first();
    }

    private function activeOrScheduledWindow(): ?MaintenanceWindow
    {
        return MaintenanceWindow::query()
            ->whereNull('cancelled_at')
            ->where('ends_at', '>', now())
            ->latest('starts_at')
            ->first();
    }

    /**
     * @return array<string,mixed>
     */
    private function payload(MaintenanceWindow $window): array
    {
        return [
            'id' => $window->id,
            'starts_at' => BaseResource::instantOnWire($window->starts_at),
            'ends_at' => BaseResource::instantOnWire($window->ends_at),
            'mode' => $window->mode,
            'severity' => $window->severity,
            'messages' => $window->messages,
            'banner_lead_minutes' => $window->banner_lead_minutes,
        ];
    }
}
