<?php

namespace App\Services\Ai;

use App\Models\Enums\AiModelKind;
use App\Models\Enums\AiModelRole;
use Illuminate\Support\Str;
use Laravel\Ai\AiManager;
use Laravel\Ai\Contracts\Providers\TranscriptionProvider;
use ReflectionMethod;
use ReflectionNamedType;

/**
 * TCK-2385 (ADR-0076 §3), TCK-2450 (ADR-0085 §3, §4) — ce que la console peut savoir d'un fournisseur : son nom
 * légal, si une clé est présente (un booléen, jamais la valeur), s'il est sélectionnable et pourquoi il ne l'est
 * pas, l'hôte de son adresse (jamais l'adresse entière) et ses modèles actifs au catalogue, les seuls affectables.
 */
final class AiProviderCatalogue
{
    public const REASON_KEY_MISSING = 'key_missing';

    public const REASON_HOST_NOT_ALLOWED = 'host_not_allowed';

    /** TCK-2423 — une clé posée, sans la déclaration du refus de l'entraînement que `privacy.ts` § 4.3 promet. */
    public const REASON_TRAINING_OPT_OUT_UNDECLARED = 'training_opt_out_undeclared';

    public function __construct(private readonly AiModelCatalogue $models) {}

    /**
     * Les entrées de `config/ai.php`, sans le double que la passerelle ajoute à l'exécution
     * ({@see AiGateway::providerFor()}) et qui reste dans la configuration jusqu'à la fin du processus.
     *
     * @return array<string, array<string, mixed>>
     */
    public static function declared(): array
    {
        return array_filter(
            config('ai.providers'),
            fn (string $key): bool => ! str_ends_with($key, AiGateway::TOOL_OUTPUT_SUFFIX),
            ARRAY_FILTER_USE_KEY,
        );
    }

    /** @return list<array{key: string, legal_name: string, key_present: bool, selectable: bool, reason: string|null, host: string|null, models: list<string>, model_kinds: object}> */
    public function describe(): array
    {
        $providers = [];
        foreach (self::declared() as $key => $provider) {
            $reason = $this->unselectableReason($key);
            $kinds = $this->models->assignableKinds($key);
            $providers[] = [
                'key' => $key,
                'legal_name' => (string) ($provider['legal_name'] ?? $key),
                'key_present' => filled($provider['key'] ?? null),
                'selectable' => $reason === null,
                'reason' => $reason,
                'host' => $this->hostOf($key),
                'models' => array_map(strval(...), array_keys($kinds)),
                // P274.08 — un objet, même vide : la console n'y propose que les modèles de la nature d'un rôle.
                'model_kinds' => (object) $kinds,
            ];
        }

        return $providers;
    }

    public function has(string $provider): bool
    {
        return array_key_exists($provider, self::declared());
    }

    public function keyPresent(string $provider): bool
    {
        return filled(self::declared()[$provider]['key'] ?? null);
    }

    /** Déclaré, avec une clé et une adresse acceptée (ADR-0085 §4). `privacy.ts` est tenu par la garde, en CI. */
    public function selectable(string $provider): bool
    {
        return $this->has($provider) && $this->unselectableReason($provider) === null;
    }

    /** @return list<string> */
    public function selectableKeys(): array
    {
        return array_values(array_filter(array_keys(self::declared()), $this->selectable(...)));
    }

    /** Pourquoi un fournisseur déclaré n'est pas sélectionnable. La clé d'abord : sans elle, rien ne part de toute façon. */
    public function unselectableReason(string $provider): ?string
    {
        if (! $this->keyPresent($provider)) {
            return self::REASON_KEY_MISSING;
        }
        if ((self::declared()[$provider]['training_opt_out'] ?? true) !== true) {
            return self::REASON_TRAINING_OPT_OUT_UNDECLARED;
        }

        return $this->addressAccepted($provider) ? null : self::REASON_HOST_NOT_ALLOWED;
    }

    /** Le code `ai.*` de ce qui empêche de joindre ce fournisseur, ou `null`. */
    public function refusalCode(string $provider): ?string
    {
        if (! $this->has($provider)) {
            return 'ai.provider_unknown';
        }

        return match ($this->unselectableReason($provider)) {
            self::REASON_KEY_MISSING => 'ai.provider_key_missing',
            self::REASON_HOST_NOT_ALLOWED => 'ai.provider_host_not_allowed',
            self::REASON_TRAINING_OPT_OUT_UNDECLARED => 'ai.provider_unreachable',
            default => null,
        };
    }

    /**
     * Clé posée, adresse refusée : ce que la sonde de santé signale, sans nommer ni le fournisseur ni son adresse. Jugé sur
     * l'adresse, pas sur le motif : l'absence de déclaration d'un fournisseur d'embeddings masquerait ici un mauvais hôte.
     */
    public function anyKeyedWithRefusedAddress(): bool
    {
        foreach (array_keys(self::declared()) as $key) {
            if ($this->keyPresent($key) && ! $this->addressAccepted($key)) {
                return true;
            }
        }

        return false;
    }

    /** TCK-2423 — un fournisseur d'embeddings ne joue pas un rôle de texte, et l'inverse non plus. */
    public function servesEmbeddings(string $provider): bool
    {
        return (config('ai.providers')[$provider]['serves'] ?? null) === 'embeddings';
    }

    /**
     * TCK-2979 (ADR-0131 § 8) — le pilote du SDK derrière ce fournisseur sait-il transcrire ? Lu sur le type que rend
     * la fabrique du pilote (`AiManager::create<Pilote>Driver`), sans instancier le fournisseur : `openai` et
     * `openrouter` transcrivent, `anthropic` et `voyageai` non.
     */
    public function transcribes(string $provider): bool
    {
        $driver = self::declared()[$provider]['driver'] ?? null;
        $method = is_string($driver) ? 'create'.Str::studly($driver).'Driver' : null;
        if ($method === null || ! method_exists(AiManager::class, $method)) {
            return false;
        }
        $type = (new ReflectionMethod(AiManager::class, $method))->getReturnType();

        return $type instanceof ReflectionNamedType && is_subclass_of($type->getName(), TranscriptionProvider::class);
    }

    /**
     * TCK-2979 — le fournisseur peut-il jouer ce rôle ? Les embeddings et le texte ne se mélangent pas (TCK-2423) ; le rôle
     * `transcription` exige un fournisseur qui transcrit, et un fournisseur qui ne fait que transcrire (`serves`) ne joue
     * aucun autre rôle. Le SEUL juge de `ai.provider_role_mismatch`, pour les rôles comme pour les usages.
     */
    public function servesRole(string $provider, AiModelRole $role): bool
    {
        if ($this->servesEmbeddings($provider) !== ($role === AiModelRole::Embedding)) {
            return false;
        }
        if ($role === AiModelRole::Transcription) {
            return $this->transcribes($provider);
        }

        return (config('ai.providers')[$provider]['serves'] ?? null) !== 'transcription';
    }

    /** Sans requête : aucune clé d'embeddings, et l'appariement du Radar ne change pas d'une ligne. */
    public function anyEmbeddingKeyPresent(): bool
    {
        foreach (array_keys(config('ai.providers')) as $provider) {
            if ($this->servesEmbeddings($provider) && $this->keyPresent($provider)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Une clé ; le refus de l'entraînement déclaré, pour un fournisseur qui le demande ; une adresse https sur un hôte que la
     * configuration accepte, quand elle en déclare (ADR-0085 §4). Sinon, rien ne lui est envoyé.
     */
    public function embeddingKeyWithoutDeclaration(): bool
    {
        foreach (array_keys(config('ai.providers')) as $provider) {
            if ($this->servesEmbeddings($provider) && $this->keyPresent($provider)
                && (config('ai.providers')[$provider]['training_opt_out'] ?? true) !== true) {
                return true;
            }
        }

        return false;
    }

    /** Sélectionnable, et `https` même en `local` et `testing` : un texte d'annonce ne part pas en clair, jamais. */
    public function reachable(string $provider): bool
    {
        return $this->selectable($provider) && strtolower((string) ($this->addressParts($provider)['scheme'] ?? '')) === 'https';
    }

    /** P274.08 — le modèle que joue le test de connexion : du texte, ou des vecteurs chez un fournisseur d'embeddings. */
    public function modelToTest(string $provider): ?string
    {
        return $this->models->cheapestModel($provider, $this->servesEmbeddings($provider) ? AiModelKind::Embedding : AiModelKind::Text);
    }

    /** L'hôte de l'adresse, le seul détail qui en sorte, avec son port s'il n'est pas celui du schéma. Une adresse illisible n'en a pas. */
    public function hostOf(string $provider): ?string
    {
        $parts = $this->addressParts($provider);
        if (! isset($parts['host'])) {
            return null;
        }
        $host = strtolower($parts['host']);
        $port = $parts['port'] ?? null;
        $default = ['https' => 443, 'http' => 80][strtolower((string) ($parts['scheme'] ?? ''))] ?? null;

        return $port === null || $port === $default ? $host : "{$host}:{$port}";
    }

    /**
     * Comparaison exacte, sans joker, port compris : un port qui n'est pas celui du schéma s'écrit dans `allowed_hosts`
     * (`hote:8443`). `https` seul hors `local` et `testing`. Une adresse à identifiants est refusée : `parse_url` et le
     * client HTTP pourraient ne pas y lire le même hôte (une barre inverse devant `@`).
     */
    private function addressAccepted(string $provider): bool
    {
        $parts = $this->addressParts($provider);
        if ($parts === null || ! isset($parts['host'], $parts['scheme']) || isset($parts['user']) || isset($parts['pass'])) {
            return false;
        }
        $schemes = app()->environment(['local', 'testing']) ? ['https', 'http'] : ['https'];
        if (! in_array(strtolower($parts['scheme']), $schemes, true)) {
            return false;
        }
        $allowed = array_map(strtolower(...), (array) (self::declared()[$provider]['allowed_hosts'] ?? []));

        return in_array($this->hostOf($provider), $allowed, true);
    }

    /** @return array<string, int|string>|null */
    private function addressParts(string $provider): ?array
    {
        $url = self::declared()[$provider]['url'] ?? null;
        if (! is_string($url)) {
            return null;
        }
        $parts = parse_url($url);

        return is_array($parts) ? $parts : null;
    }
}
