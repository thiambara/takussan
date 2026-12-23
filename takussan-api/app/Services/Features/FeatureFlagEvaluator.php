<?php

namespace App\Services\Features;

use App\Domain\Features\Flag;
use App\Models\Concerns\HasProfiles;
use App\Models\FeatureFlag;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;

class FeatureFlagEvaluator
{
    /**
     * TCK-3075 — la liste FERMÉE des rôles qu'un segment `roles` peut cibler : les types que
     * {@see HasProfiles::profileTypes()} peut émettre, dans son ordre (ce qu'on EST, puis ce
     * qu'on FAIT). La console les propose en cases (`meta.profile_types`) au lieu d'une saisie libre ;
     * `FeatureFlagIndexTest` la confronte à `profileTypes()`.
     */
    public const PROFILE_TYPES = ['super_admin', 'agency_admin', 'agent', 'owner', 'service_provider', 'customer', 'tenant'];

    public function isEnabled(string $key, ?User $user = null): bool
    {
        $catalogue = Flag::tryFrom($key);
        if (! $catalogue) {
            return false;
        }

        if ($user) {
            $override = Cache::get($this->overrideKey($user, $key));
            if ($override !== null) {
                return (bool) $override;
            }
        }

        $stored = FeatureFlag::query()->where('key', $key)->first();

        return $stored !== null && $this->evaluate($stored, $user);
    }

    /**
     * Le jugement d'une ligne stockée : activée, puis segments (rôles, agences, déploiement
     * progressif). Séparé du catalogue pour rester éprouvable quand le catalogue est vide (TCK-600).
     */
    public function evaluate(FeatureFlag $stored, ?User $user = null): bool
    {
        $key = $stored->key;
        if (! $stored->enabled) {
            return false;
        }

        $segments = self::normalizeSegments($stored->segments_json ?? []);
        if ($segments === []) {
            return true;
        }

        if (! $user) {
            return false;
        }

        // TCK-2006 (P176.05 ; ADR-0005, amendement du 2026-10-23, point 2) — les profils ACTIFS
        // seulement : un drapeau ciblé par rôle n'atteint plus un profil suspendu.
        $roles = $segments['roles'] ?? [];
        if (is_array($roles) && $roles !== [] && collect($roles)->intersect($user->activeProfileTypes())->isNotEmpty()) {
            return true;
        }

        // TCK-2006 — toutes les agences où le compte a un profil actif, et non `$user->agency_id`, qui
        // ne suit que l'agence active et vaut `null` pour un compte de deux agences sans profil résolu.
        $agencyIds = $segments['agency_ids'] ?? [];
        if (is_array($agencyIds) && $agencyIds !== []
            && array_intersect($user->activeAgencyIds(), array_map('intval', $agencyIds)) !== []) {
            return true;
        }

        $percentage = (int) ($segments['rollout_percentage'] ?? 0);
        if ($percentage > 0) {
            return $this->bucket($key, $user->id) < min($percentage, 100);
        }

        return false;
    }

    /**
     * TCK-1125 (P98.01) — des segments qui ne ciblent rien (aucun rôle, aucune agence, 0 %) ne
     * restreignent rien : ils valent `[]`, « sans restriction ». C'est le corps que le dialogue de
     * la console envoie sans ciblage, et que l'écran affiche « Global ». Même règle que
     * `AnnouncementResolver::declaresNoRestriction()` (TCK-366) : une clé inconnue n'est pas
     * vide, et les segments restent tels quels (fail-closed).
     *
     * @param  array<string, mixed>  $segments
     * @return array<string, mixed>
     */
    public static function normalizeSegments(array $segments): array
    {
        foreach ($segments as $cle => $valeur) {
            $vide = match ($cle) {
                'roles', 'agency_ids' => ! is_array($valeur) || $valeur === [],
                'rollout_percentage' => $valeur === null || (int) $valeur <= 0,
                default => false,
            };

            if (! $vide) {
                return $segments;
            }
        }

        return [];
    }

    /**
     * @return array<string,bool>
     */
    public function forUser(User $user, bool $clientVisibleOnly = true): array
    {
        return collect(Flag::cases())
            ->filter(fn (Flag $flag) => ! $clientVisibleOnly || $flag->clientVisible())
            ->mapWithKeys(fn (Flag $flag) => [$flag->value => $this->isEnabled($flag->value, $user)])
            ->all();
    }

    public function setOverride(User $user, string $key, bool $enabled): void
    {
        abort_code_unless(Flag::tryFrom($key), 404, 'feature_flag.unknown');
        $expiresAt = now()->addHour();
        Cache::put($this->overrideKey($user, $key), $enabled, $expiresAt);
        // TCK-3075 — l'échéance, sous sa propre clé : la valeur de la bascule reste un booléen, lu tel quel par
        // `isEnabled()`, et la console dit « encore 45 min ».
        Cache::put($this->overrideExpiryKey($user, $key), $expiresAt->toIso8601String(), $expiresAt);
    }

    /**
     * TCK-3075 — la bascule de session de l'opérateur sur une fonction, telle qu'elle est posée : `enabled` vaut
     * `null` sans bascule, et `expires_at` est l'échéance (une heure après la pose), `null` si elle n'est pas connue.
     *
     * @return array{enabled: ?bool, expires_at: ?CarbonImmutable}
     */
    public function override(User $user, string $key): array
    {
        $enabled = Cache::get($this->overrideKey($user, $key));
        if ($enabled === null) {
            return ['enabled' => null, 'expires_at' => null];
        }
        $expiresAt = Cache::get($this->overrideExpiryKey($user, $key));

        return [
            'enabled' => (bool) $enabled,
            'expires_at' => is_string($expiresAt) ? CarbonImmutable::parse($expiresAt) : null,
        ];
    }

    public function bucket(string $key, int $userId): int
    {
        return (int) (hexdec(substr(hash('xxh3', "{$key}:{$userId}"), 0, 8)) % 100);
    }

    private function overrideKey(User $user, string $key): string
    {
        return "feature_flag_override:{$user->id}:{$key}";
    }

    private function overrideExpiryKey(User $user, string $key): string
    {
        return "feature_flag_override_expires:{$user->id}:{$key}";
    }
}
