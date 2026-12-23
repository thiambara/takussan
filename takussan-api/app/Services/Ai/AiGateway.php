<?php

namespace App\Services\Ai;

use App\Ai\Agents\FilResume;
use App\Ai\Agents\SocleAgent;
use App\Jobs\Copilote\TranscrireLaNoteVocale;
use App\Models\AiCall;
use App\Models\AiUsageSetting;
use App\Models\Enums\AiCallOutcome;
use App\Models\Enums\AiDataClass;
use App\Models\Enums\AiModelRole;
use App\Models\Enums\AiRefusalReason;
use App\Services\Ai\Exceptions\AiRefused;
use App\Services\Ai\Exceptions\AiUnavailable;
use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Laravel\Ai\Contracts\Files\TranscribableAudio;
use Laravel\Ai\Embeddings;
use Laravel\Ai\Enums\Lab;
use Laravel\Ai\Exceptions\AiException;
use Laravel\Ai\Exceptions\FailoverableException;
use Laravel\Ai\Responses\Data\FinishReason;
use Laravel\Ai\Responses\Data\TextUsage;
use Laravel\Ai\Responses\Data\Usage;
use Laravel\Ai\Responses\StructuredAgentResponse;
use Laravel\Ai\Transcription;
use LogicException;
use Psr\Http\Message\ResponseInterface;
use Throwable;

/**
 * TCK-2383 (ADR-0076 §5) — l'UNIQUE point d'appel d'un modèle. Dans cet ordre, non négociable :
 * autorité de l'appelant, coupe-circuit, budget, données (refus, masquage), cache par empreinte,
 * appel maillon par maillon avec bascule, journal. Chaque refus, chaque tentative auprès d'un
 * fournisseur et un rôle sans modèle ont leur ligne de `ai_calls`. Une évaluation (`AiRequest::$evaluation`) ne juge ni l'autorité ni le budget et
 * n'emprunte pas le cache : elle doit mesurer le modèle, pas une réponse gardée.
 *
 * TCK-2386 — une requête à pièces jointes, pour un usage `AttachmentsUseVision`, joue la chaîne du
 * rôle `vision` et chacune de ses lignes de journal porte ce rôle (`roleFor()`).
 */
final class AiGateway
{
    /** Le suffixe du double, sortie par outil, d'un fournisseur ({@see self::providerFor()}). */
    public const TOOL_OUTPUT_SUFFIX = '-sortie-par-outil';

    /** Délai d'un appel d'embeddings : un lot tient sous le `$timeout` du job (`EmbedRadarListings`). */
    public const EMBEDDING_TIMEOUT_SECONDS = 30;

    /** TCK-2976 — délai au plus d'un appel de transcription (60 s d'audio au plus, ADR-0038) : {@see self::transcriptionTimeout()}. */
    private const TRANSCRIPTION_TIMEOUT_SECONDS = 30;

    /** TCK-2976 — la langue imposée à toute transcription : le français (le wolof est en pause). */
    public const TRANSCRIPTION_LANGUAGE = 'fr';

    /** `ai_calls.warning` du maillon refusé puis basculé ({@see self::rejectionFailsOver()}), ou qui a répondu par une redirection. */
    public const WARNING_PROVIDER_REJECTED = 'provider_rejected';

    /** `ai_calls.warning` d'une réponse sans décompte de jetons : son coût vaut zéro, et le budget n'en sait rien (TCK-2450). */
    public const WARNING_USAGE_MISSING = 'usage_missing';

    /** `ai_calls.warning` d'une réponse dont le modèle n'a pas de tarif : son coût vaut zéro, et le budget n'en sait rien (P274.06). */
    public const WARNING_MODEL_UNPRICED = 'model_unpriced';

    /** Les refus qui ne disent rien du maillon suivant. 401 et 403 restent dehors : une clé refusée doit se voir. */
    private const REJECTIONS_THAT_FAIL_OVER = [400, 404, 408, 413, 422, 500];

    public function __construct(
        private readonly AiUsageRegistry $registry,
        private readonly ModelResolver $resolver,
        private readonly AiBudget $budget,
        private readonly AiDataGuard $dataGuard,
        private readonly AiAuthority $authority,
        private readonly PromptRepository $prompts,
        private readonly AiCostCalculator $costs,
        private readonly AiProviderCatalogue $providers,
    ) {}

    public function run(AiRequest $request): AiResult
    {
        $usage = $this->registry->get($request->usageKey);
        // TCK-2976 — un usage de transcription se joue par `transcribe()`, jamais ici : refusé avant tout journal.
        if ($usage instanceof TranscriptionUsage) {
            throw new LogicException("L'usage « {$usage->key()} » se joue par AiGateway::transcribe().");
        }
        $setting = AiUsageSetting::query()->where('usage_key', $usage->key())->first();

        $this->admit($usage, $setting, $request);
        $input = $this->dataGuard->prepare($usage, $request->input);

        $chain = $request->link !== null ? [$request->link] : $this->resolver->chainFor($usage, $setting, $this->roleFor($usage, $request));
        if ($chain === []) {
            $this->journal($usage, $request, ['outcome' => AiCallOutcome::Error, 'error_code' => 'ai.role_unassigned']);

            throw new AiUnavailable('ai.role_unassigned');
        }

        // Seuls les usages publics sont mis en cache : la clé ne porte ni agence ni acteur, et la
        // réponse d'un usage non public pourrait fuiter ou se révéler d'une agence à l'autre.
        $cacheable = $usage->cacheTtlSeconds() > 0 && $usage->maxDataClass() === AiDataClass::Publique && $request->attachments === [] && ! $request->evaluation;
        $cacheKey = $this->cacheKey($usage, $input, $chain[0]);
        $hit = $cacheable ? $this->cacheGet($usage, $cacheKey) : null;
        if (is_array($hit)) {
            $call = $this->journal($usage, $request, [
                'provider' => $hit['provider'], 'model' => $hit['model'],
                'outcome' => AiCallOutcome::CacheHit, 'cost_estimate_usd' => AiMoney::ZERO,
            ]);

            return new AiResult($hit['text'], $hit['structured'], $call, true);
        }

        $instructions = $this->prompts->load($usage->key(), $usage->promptVersion());
        $last = null;
        // P274.09 — les réponses inexploitables sont payées : l'échec final dit combien.
        $paid = AiMoney::ZERO;
        // TCK-2450 — un maillon refusé ne part pas : il ne prend pas sa part du délai des autres.
        $reachable = max(1, $request->chainLength ?? $this->reachableLinks($chain));
        foreach ($chain as $rank => $link) {
            // TCK-2450 (ADR-0085 §4) — une chaîne en base peut nommer un fournisseur devenu non sélectionnable : rien
            // ne part chez lui, et la chaîne passe au maillon suivant. Sur le dernier, `providers_unavailable` en porte la cause.
            $refusal = $this->providers->refusalCode($link->provider);
            if ($refusal !== null) {
                $this->journal($usage, $request, $this->linkColumns($link) + ['outcome' => AiCallOutcome::FailedOver, 'error_code' => $refusal]);
                $last = new AiUnavailable($refusal);

                continue;
            }
            $started = hrtime(true);
            $driver = $this->driverOf($link);
            try {
                $agent = app($usage->agentClass())->configure($instructions, $link->maxTokens, $reachable, $this->routingOptions($link, $driver));
                $response = $this->withoutFollowingRedirects(fn () => $agent->prompt($input, $request->attachments, provider: $this->providerFor($agent, $link, $driver), model: $link->model));
            } catch (AiUnavailable $e) {
                $this->journal($usage, $request, $this->linkColumns($link) + [
                    'outcome' => AiCallOutcome::FailedOver, 'error_code' => $e->getMessage(), 'duration_ms' => $this->elapsed($started),
                    'warning' => self::WARNING_PROVIDER_REJECTED,
                ]);
                $last = $e;

                continue;
            } catch (FailoverableException $e) {
                $this->journal($usage, $request, $this->linkColumns($link) + [
                    'outcome' => AiCallOutcome::FailedOver, 'error_code' => AiErrorCode::fromThrowable($e), 'duration_ms' => $this->elapsed($started),
                ]);
                $last = $e;

                continue;
            } catch (Throwable $e) {
                $failsOver = $rank < array_key_last($chain) && $this->rejectionFailsOver($e, $driver);
                $this->journal($usage, $request, $this->linkColumns($link) + [
                    'outcome' => $failsOver ? AiCallOutcome::FailedOver : AiCallOutcome::Error, 'error_code' => AiErrorCode::fromThrowable($e), 'duration_ms' => $this->elapsed($started),
                    'warning' => $failsOver ? self::WARNING_PROVIDER_REJECTED : null,
                ]);
                if (! $failsOver) {
                    throw $e;
                }
                $last = $e;

                continue;
            }

            $cost = $this->costs->estimate($link->provider, $link->model, $response->usage);
            $paid = AiMoney::add($paid, $cost ?? AiMoney::ZERO);
            $stop = $response->steps->last()?->finishReason;
            $spent = $this->linkColumns($link) + [
                'stop_reason' => $stop?->value,
                'input_tokens' => $response->usage->inputTokens,
                'output_tokens' => $response->usage->outputTokens,
                'cache_read_tokens' => $response->usage->cacheReadInputTokens ?? 0,
                'cache_write_tokens' => $response->usage->cacheWriteInputTokens ?? 0,
                'cost_estimate_usd' => $cost,
                'warning' => $this->spendWarning($response->usage, $cost),
                'duration_ms' => $this->elapsed($started),
            ];
            // TCK-2399 — une réponse coupée ou filtrée est inexploitable : le maillon a échoué, mais il
            // a été payé (ses jetons comptent au budget). Elle n'entre pas dans le cache.
            $unusable = match ($stop) {
                FinishReason::Length => 'ai.response_truncated',
                FinishReason::ContentFilter => 'ai.response_filtered',
                default => null,
            };
            if ($unusable !== null) {
                $this->journal($usage, $request, $spent + ['outcome' => AiCallOutcome::FailedOver, 'error_code' => $unusable]);
                $last = new AiUnavailable($unusable);

                continue;
            }

            $structured = $response instanceof StructuredAgentResponse ? $response->toArray() : null;
            // TCK-2433, TCK-2449 — sans mode strict sur ce pilote, rien ne contraint le modèle : une réponse
            // qui ne rend pas de sortie (ni appel d'outil, ni JSON dans le texte) est inexploitable, payée, et
            // le maillon a échoué.
            if (! $agent->usesStrictSchema($driver) && $response instanceof StructuredAgentResponse && $structured === []) {
                $this->journal($usage, $request, $spent + ['outcome' => AiCallOutcome::FailedOver, 'error_code' => 'ai.response_invalid']);
                $last = new AiUnavailable('ai.response_invalid');

                continue;
            }
            $call = $this->journal($usage, $request, $spent + ['outcome' => AiCallOutcome::Success]);
            if ($cacheable) {
                $this->cachePut($usage, $cacheKey, [
                    'text' => $response->text, 'structured' => $structured,
                    'provider' => $link->provider, 'model' => $link->model,
                ]);
            }

            return new AiResult($response->text, $structured, $call, false);
        }

        throw new AiUnavailable('ai.providers_unavailable', $last, $paid);
    }

    /**
     * Les maillons d'une chaîne qui partiront : ils se partagent le temps du travail.
     *
     * @param  list<ModelLink>  $chain
     */
    public function reachableLinks(array $chain): int
    {
        return count(array_filter($chain, fn (ModelLink $link): bool => $this->providers->refusalCode($link->provider) === null));
    }

    /**
     * TCK-2450 (ADR-0085 §3) — le contrôle d'hôte ne porte que sur l'adresse configurée : ni le corps ni la clé ne
     * suivent une redirection, quel que soit le pilote. Le SDK construit sa requête par la façade `Http`, sans
     * option : seul un middleware global l'atteint, posé le temps de l'appel, puis rendu tel qu'il était. Il voit chaque
     * réponse avant le suivi de Guzzle, donc tout 3xx, avec ou sans `Location`. Pas `allow_redirects => false` : le corps
     * vide d'un 307 arriverait au SDK, et y lèverait une `TypeError` qui ne dit rien de la cause.
     *
     * @template T
     *
     * @param  callable(): T  $call
     * @return T
     */
    private function withoutFollowingRedirects(callable $call): mixed
    {
        $factory = Http::getFacadeRoot();
        $middleware = (fn () => $this->globalMiddleware)->call($factory);
        $factory->globalResponseMiddleware(static function (ResponseInterface $response): ResponseInterface {
            if ($response->getStatusCode() >= 300 && $response->getStatusCode() < 400) {
                throw new AiUnavailable('ai.provider_redirected');
            }

            return $response;
        });

        try {
            return $call();
        } finally {
            (function () use ($middleware): void {
                $this->globalMiddleware = $middleware;
            })->call($factory);
        }
    }

    /** Une réponse sans jetons coûte zéro : le dire d'abord, un tarif absent n'y changerait rien. */
    private function spendWarning(Usage $usage, ?string $cost): ?string
    {
        return match (true) {
            $usage->inputTokens === 0 && $usage->outputTokens === 0 => self::WARNING_USAGE_MISSING,
            $cost === null => self::WARNING_MODEL_UNPRICED,
            default => null,
        };
    }

    /**
     * TCK-2423 (ADR-0076, amendement du 2026-10-31) — des vecteurs, dans le même ordre que {@see self::run()} : autorité,
     * coupe-circuit, budget, données (refus, masquage de chaque entrée), appel maillon par maillon avec la même bascule, journal. Un
     * {@see EmbeddingUsage} tourne sans acteur : une tâche planifiée, que personne ne demande. Pas de cache : c'est l'empreinte
     * du contenu, chez l'appelant, qui évite de payer deux fois.
     *
     * @param  list<string>  $inputs
     */
    public function embed(AiRequest $request, array $inputs, int $dimensions): AiEmbeddingResult
    {
        $usage = $this->registry->get($request->usageKey);
        $setting = AiUsageSetting::query()->where('usage_key', $usage->key())->first();

        $this->admit($usage, $setting, $request);
        $inputs = array_map(fn (string $input): string => $this->dataGuard->prepare($usage, $input), $inputs);

        $chain = $request->link !== null ? [$request->link] : $this->resolver->chainFor($usage, $setting, $usage->role());
        if ($chain === []) {
            $this->journal($usage, $request, ['outcome' => AiCallOutcome::Error, 'error_code' => 'ai.role_unassigned']);

            throw new AiUnavailable('ai.role_unassigned');
        }

        $last = null;
        foreach ($chain as $rank => $link) {
            if (! $this->providers->reachable($link->provider)) {
                $this->journal($usage, $request, $this->linkColumns($link) + ['outcome' => AiCallOutcome::FailedOver, 'error_code' => 'ai.provider_unreachable']);
                $last = new AiUnavailable('ai.provider_unreachable');

                continue;
            }

            $started = hrtime(true);
            try {
                $response = $this->withoutFollowingRedirects(fn () => Embeddings::for($inputs)
                    ->dimensions($dimensions)
                    ->timeout(self::EMBEDDING_TIMEOUT_SECONDS)
                    ->withProviderOptions(config("ai.providers.{$link->provider}.embedding_options", []))
                    ->generate($link->provider, $link->model));
            } catch (AiUnavailable $e) {
                $this->journal($usage, $request, $this->linkColumns($link) + [
                    'outcome' => AiCallOutcome::FailedOver, 'error_code' => $e->getMessage(), 'duration_ms' => $this->elapsed($started),
                    'warning' => self::WARNING_PROVIDER_REJECTED,
                ]);
                $last = $e;

                continue;
            } catch (FailoverableException $e) {
                $this->journal($usage, $request, $this->linkColumns($link) + [
                    'outcome' => AiCallOutcome::FailedOver, 'error_code' => AiErrorCode::fromThrowable($e), 'duration_ms' => $this->elapsed($started),
                ]);
                $last = $e;

                continue;
            } catch (Throwable $e) {
                $failsOver = $rank < array_key_last($chain) && $this->rejectionFailsOver($e, $this->driverOf($link));
                $this->journal($usage, $request, $this->linkColumns($link) + [
                    'outcome' => $failsOver ? AiCallOutcome::FailedOver : AiCallOutcome::Error, 'error_code' => AiErrorCode::fromThrowable($e), 'duration_ms' => $this->elapsed($started),
                    'warning' => $failsOver ? self::WARNING_PROVIDER_REJECTED : null,
                ]);
                if (! $failsOver) {
                    throw $e;
                }
                $last = $e;

                continue;
            }

            // Un embedding ne paie que son entrée, au tarif `input` du catalogue.
            $tokens = $response->usage->totalTokens();
            $cost = $this->costs->estimate($link->provider, $link->model, new TextUsage(inputTokens: $tokens));
            $spent = $this->linkColumns($link) + [
                'input_tokens' => $tokens,
                'output_tokens' => 0,
                'cost_estimate_usd' => $cost,
                'warning' => $this->spendWarning($response->usage, $cost),
                'duration_ms' => $this->elapsed($started),
            ];
            // Payée, mais inexploitable : autant de vecteurs que d'entrées, de la bonne dimension, jamais nuls (une
            // similarité cosinus avec un vecteur nul rend `NaN`, que PostgreSQL classe au-dessus de tout seuil).
            if (! $this->usableVectors($response->embeddings, count($inputs), $dimensions)) {
                $this->journal($usage, $request, $spent + ['outcome' => AiCallOutcome::FailedOver, 'error_code' => 'ai.response_invalid']);
                $last = new AiUnavailable('ai.response_invalid');

                continue;
            }

            return new AiEmbeddingResult(array_values($response->embeddings), $link, $this->journal($usage, $request, $spent + ['outcome' => AiCallOutcome::Success]));
        }

        throw new AiUnavailable('ai.providers_unavailable', $last);
    }

    /**
     * TCK-2976 (ADR-0131 § 7) — le texte d'un fichier audio, dans le même ordre que {@see self::run()} : autorité,
     * coupe-circuit, budget, données ; puis la chaîne du rôle `transcription`, maillon par maillon avec la même bascule,
     * un fournisseur non sélectionnable refusé sans appel, sans suivre de redirection ; journal. Rôle vide :
     * `ai.role_unassigned`, rien ne part. La langue est imposée ({@see self::TRANSCRIPTION_LANGUAGE}). Le coût s'estime sur
     * les jetons rendus ; sans jetons, il vaut zéro avec `usage_missing`. Seul un {@see TranscriptionUsage} y entre.
     */
    public function transcribe(AiRequest $request, TranscribableAudio $audio): AiTranscriptionResult
    {
        $usage = $this->registry->get($request->usageKey);
        if (! $usage instanceof TranscriptionUsage) {
            throw new LogicException("L'usage « {$usage->key()} » ne transcrit pas.");
        }
        $setting = AiUsageSetting::query()->where('usage_key', $usage->key())->first();

        $this->admit($usage, $setting, $request);

        $chain = $request->link !== null ? [$request->link] : $this->resolver->chainFor($usage, $setting, $usage->role());
        if ($chain === []) {
            $this->journal($usage, $request, ['outcome' => AiCallOutcome::Error, 'error_code' => 'ai.role_unassigned']);

            throw new AiUnavailable('ai.role_unassigned');
        }

        $last = null;
        $timeout = self::transcriptionTimeout(count($chain));
        foreach ($chain as $rank => $link) {
            $refusal = $this->providers->refusalCode($link->provider);
            if ($refusal !== null) {
                $this->journal($usage, $request, $this->linkColumns($link) + ['outcome' => AiCallOutcome::FailedOver, 'error_code' => $refusal]);
                $last = new AiUnavailable($refusal);

                continue;
            }

            $started = hrtime(true);
            try {
                $response = $this->withoutFollowingRedirects(fn () => Transcription::of($audio)
                    ->language(self::TRANSCRIPTION_LANGUAGE)
                    ->timeout($timeout)
                    ->generate($link->provider, $link->model));
            } catch (AiUnavailable $e) {
                $this->journal($usage, $request, $this->linkColumns($link) + [
                    'outcome' => AiCallOutcome::FailedOver, 'error_code' => $e->getMessage(), 'duration_ms' => $this->elapsed($started),
                    'warning' => self::WARNING_PROVIDER_REJECTED,
                ]);
                $last = $e;

                continue;
            } catch (FailoverableException $e) {
                $this->journal($usage, $request, $this->linkColumns($link) + [
                    'outcome' => AiCallOutcome::FailedOver, 'error_code' => AiErrorCode::fromThrowable($e), 'duration_ms' => $this->elapsed($started),
                ]);
                $last = $e;

                continue;
            } catch (Throwable $e) {
                $failsOver = $rank < array_key_last($chain) && $this->rejectionFailsOver($e, $this->driverOf($link));
                $this->journal($usage, $request, $this->linkColumns($link) + [
                    'outcome' => $failsOver ? AiCallOutcome::FailedOver : AiCallOutcome::Error, 'error_code' => AiErrorCode::fromThrowable($e), 'duration_ms' => $this->elapsed($started),
                    'warning' => $failsOver ? self::WARNING_PROVIDER_REJECTED : null,
                ]);
                if (! $failsOver) {
                    throw $e;
                }
                $last = $e;

                continue;
            }

            $cost = $this->costs->estimate($link->provider, $link->model, $response->usage);
            $spent = $this->linkColumns($link) + [
                'input_tokens' => $response->usage->inputTokens,
                'output_tokens' => $response->usage->outputTokens,
                'cost_estimate_usd' => $cost,
                'warning' => $this->spendWarning($response->usage, $cost),
                'duration_ms' => $this->elapsed($started),
            ];
            // Payée, mais inexploitable : un texte vide ne dit rien de la note, le maillon a échoué.
            if (trim($response->text) === '') {
                $this->journal($usage, $request, $spent + ['outcome' => AiCallOutcome::FailedOver, 'error_code' => 'ai.response_invalid']);
                $last = new AiUnavailable('ai.response_invalid');

                continue;
            }

            // Le SDK ne rend pas la langue détectée : la langue imposée à l'appel en tient lieu.
            return new AiTranscriptionResult(trim($response->text), self::TRANSCRIPTION_LANGUAGE, $link, $this->journal($usage, $request, $spent + ['outcome' => AiCallOutcome::Success]));
        }

        throw new AiUnavailable('ai.providers_unavailable', $last);
    }

    /**
     * TCK-3163 — le délai d'UN maillon : le budget d'appel du job, moins l'attente de nouvelle tentative du SDK, partagé
     * entre les maillons, comme {@see FilResume::timeout()}. Un job tué par son `$timeout` n'écrit rien et ne signale rien.
     */
    public static function transcriptionTimeout(int $links): int
    {
        $share = intdiv(TranscrireLaNoteVocale::AI_CALL_BUDGET_SECONDS - FilResume::SDK_RETRY_WAIT_SECONDS * $links, $links);

        return max(FilResume::MIN_TIMEOUT_SECONDS, min(self::TRANSCRIPTION_TIMEOUT_SECONDS, $share));
    }

    /** @param  array<int, array<float>>  $vectors */
    private function usableVectors(array $vectors, int $count, int $dimensions): bool
    {
        if (count($vectors) !== $count) {
            return false;
        }
        foreach ($vectors as $vector) {
            if (count($vector) !== $dimensions || array_filter($vector, fn ($value): bool => (float) $value !== 0.0) === []) {
                return false;
            }
        }

        return true;
    }

    /**
     * L'autorité, le coupe-circuit, le budget et le refus de données, dans cet ordre (ADR-0076 §5). Une évaluation ne juge ni
     * l'autorité ni le budget ; un usage d'embeddings sans acteur ne juge pas l'autorité.
     */
    private function admit(AiUsage $usage, ?AiUsageSetting $setting, AiRequest $request): void
    {
        $unattended = $usage instanceof EmbeddingUsage && $request->actor === null;
        if (! $request->evaluation && ! $unattended && ! $this->authority->allows($request->actor, $usage->authority(), $request->agencyId)) {
            throw $this->refuse($usage, $request, AiRefusalReason::Forbidden);
        }
        if ($setting !== null && ! $setting->enabled) {
            throw $this->refuse($usage, $request, AiRefusalReason::KillSwitch);
        }
        if (! $request->evaluation && $this->budget->exhausted($usage, $setting, $request->agencyId)) {
            throw $this->refuse($usage, $request, AiRefusalReason::Budget);
        }
        if (($reason = $this->dataGuard->refusalFor($usage, $request->dataClasses)) !== null) {
            throw $this->refuse($usage, $request, $reason);
        }
    }

    /** Un cache indisponible est un cache vide : il ne doit jamais coûter une réponse déjà payée. */
    private function cacheGet(AiUsage $usage, string $key): mixed
    {
        try {
            return Cache::get($key);
        } catch (Throwable $e) {
            Log::warning('ai.cache_unavailable', ['usage' => $usage->key(), 'error' => class_basename($e)]);

            return null;
        }
    }

    /** @param  array<string, mixed>  $value */
    private function cachePut(AiUsage $usage, string $key, array $value): void
    {
        try {
            Cache::put($key, $value, $usage->cacheTtlSeconds());
        } catch (Throwable $e) {
            Log::warning('ai.cache_unavailable', ['usage' => $usage->key(), 'error' => class_basename($e)]);
        }
    }

    private function refuse(AiUsage $usage, AiRequest $request, AiRefusalReason $reason): AiRefused
    {
        return new AiRefused($reason, $this->journal($usage, $request, [
            'outcome' => AiCallOutcome::Refused, 'refusal_reason' => $reason,
        ]));
    }

    /** @param  array<string, mixed>  $columns */
    private function journal(AiUsage $usage, AiRequest $request, array $columns): AiCall
    {
        return AiCall::query()->create($columns + [
            'usage_key' => $usage->key(),
            'role' => $this->roleFor($usage, $request),
            'prompt_version' => $usage->promptVersion(),
            'is_evaluation' => $request->evaluation,
            'agency_id' => $request->agencyId,
            'actor_id' => $request->actor?->getKey(),
            'subject_type' => $request->subject?->getMorphClass(),
            'subject_id' => $request->subject?->getKey(),
        ]);
    }

    /** Le rôle joué : `vision` quand la requête porte des pièces jointes et que l'usage le demande. */
    private function roleFor(AiUsage $usage, AiRequest $request): AiModelRole
    {
        return $request->attachments !== [] && $usage instanceof AttachmentsUseVision ? AiModelRole::Vision : $usage->role();
    }

    /**
     * TCK-2449 (ADR-0085, amendement du 2026-10-31) — hors d'Anthropic, ce qu'un point d'accès accepte peut changer
     * sans commit : un refus ne condamne pas le maillon suivant, et une panne peut arriver en HTTP 200 (une
     * `AiException` de classe exacte, écrite par le SDK sur un corps qui porte `error`). Une clé refusée, dans le
     * statut ou dans le corps, ne bascule pas : elle doit se voir. Sur Anthropic, rien ne change : un schéma refusé
     * y reste bruyant (TCK-2433), et 500 et 408 y arrêtent aussi la chaîne, par choix de ne rien y changer.
     */
    private function rejectionFailsOver(Throwable $e, string $driver): bool
    {
        if ($driver === Lab::Anthropic->value) {
            return false;
        }

        return $e instanceof RequestException
            ? in_array($e->response->status(), self::REJECTIONS_THAT_FAIL_OVER, true)
            : $e::class === AiException::class && AiErrorCode::fromThrowable($e) !== 'ai.provider_auth';
    }

    /** Le pilote du maillon. Une entrée absente de la configuration : son nom, comme le fait le SDK (`AiManager`). */
    private function driverOf(ModelLink $link): string
    {
        return config("ai.providers.{$link->provider}.driver", $link->provider);
    }

    /**
     * TCK-2450 — ce que `privacy.ts` § 4.3 promet ne dépend pas du nom de l'entrée : le pilote décide, et une entrée
     * renommée qui ne déclarerait rien reçoit les mêmes options. `store` n'a pas de réglage : OpenAI conserverait
     * sinon les réponses 30 jours. Le bloc `provider` d'une entrée `openrouter` l'emporte sur ces défauts.
     *
     * @return array<string, mixed>
     */
    private function routingOptions(ModelLink $link, string $driver): array
    {
        return match ($driver) {
            Lab::OpenAI->value => ['store' => false],
            Lab::OpenRouter->value => ['provider' => (array) config("ai.providers.{$link->provider}.provider", []) + ['data_collection' => 'deny', 'require_parameters' => true]],
            default => [],
        };
    }

    /**
     * TCK-2433, TCK-2449 — le fournisseur que laravel/ai doit jouer pour ce maillon. Un agent non strict sur
     * ce pilote ({@see SocleAgent::usesStrictSchema()}) reçoit un double de l'entrée configurée, tous ses
     * réglages gardés, à `use_native_structured_output` faux : sur `anthropic`, laravel/ai y demande la sortie
     * par un outil au lieu d'`output_config` (il ne le règle que par fournisseur). Les pilotes `openai`,
     * `openrouter` et `openai-compatible` ignorent ce réglage ; leur `strict` suit l'attribut `#[Strict]`,
     * qu'aucun agent ne porte. Le double n'existe qu'à l'exécution, hors de la liste fermée de `config/ai.php` ;
     * le journal, le coût et la chaîne gardent le nom réel.
     */
    private function providerFor(SocleAgent $agent, ModelLink $link, string $driver): string
    {
        $base = config("ai.providers.{$link->provider}");
        if ($agent->usesStrictSchema($driver) || ! is_array($base)) {
            return $link->provider;
        }
        $alias = $link->provider.self::TOOL_OUTPUT_SUFFIX;
        config(["ai.providers.{$alias}" => ['use_native_structured_output' => false] + $base]);

        return $alias;
    }

    /** @return array{provider: string, model: string} */
    private function linkColumns(ModelLink $link): array
    {
        return ['provider' => $link->provider, 'model' => $link->model];
    }

    private function elapsed(int $started): int
    {
        return (int) round((hrtime(true) - $started) / 1_000_000);
    }

    private function cacheKey(AiUsage $usage, string $input, ModelLink $first): string
    {
        return 'ai:'.hash('sha256', json_encode(
            [$usage->key(), $usage->promptVersion(), $first->provider, $first->model, $input],
            JSON_THROW_ON_ERROR,
        ));
    }
}
