<?php

namespace App\Services\Admin\ConsoleHome;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Activity;
use App\Models\Enums\PlatformAbility;
use App\Models\Profiles\PlatformProfile;
use App\Models\User;
use App\Services\Admin\AlertTriggerService;
use App\Services\Admin\ConsoleHome\Queues\ConsoleQueue;
use App\Services\Admin\ConsoleHome\Queues\ConversationReportsQueue;
use App\Services\Admin\ConsoleHome\Queues\DuplicateRefundsQueue;
use App\Services\Admin\ConsoleHome\Queues\FailedJobsQueue;
use App\Services\Admin\ConsoleHome\Queues\KycQueue;
use App\Services\Admin\ConsoleHome\Queues\ModerationQueue;
use App\Services\Admin\ConsoleHome\Queues\PaymentsFailedQueue;
use App\Services\Admin\ConsoleHome\Queues\PayoutsToApproveQueue;
use App\Services\Admin\ConsoleHome\Queues\PrivacyRequestsQueue;
use App\Services\Admin\ConsoleHome\Queues\ProposalsQueue;
use App\Services\Admin\ConsoleHome\Queues\QueueMeasure;
use App\Services\Admin\ConsoleHome\Queues\RadarClaimsExpiringQueue;
use App\Services\Admin\ConsoleHome\Queues\RadarFollowUpsQueue;
use App\Services\Admin\ConsoleHome\Queues\RadarRepliesQueue;
use App\Services\Admin\ConsoleHome\Queues\RadarToReviewQueue;
use App\Services\Admin\ConsoleHome\Queues\UpgradeRequestsQueue;
use App\Services\Admin\ConsoleHome\Queues\WebhooksUnmatchedQueue;
use App\Services\Admin\HealthcheckService;
use App\Services\Admin\MaintenanceService;
use App\Services\Audit\ActivityLabels;
use App\Services\Reporting\PlatformMetricsSnapshotter;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * TCK-3038 (ADR-0142 § 6) — l'accueil de la console en un appel : santé, alertes, maintenance, « À traiter »,
 * « Ce mois », actions de l'équipe.
 *
 * **Non-fuite** : une section dont le niveau ne porte pas le geste est OMISE (clé absente) — jamais `null`, jamais 0.
 * Le geste d'une file est jugé ICI, et nulle part ailleurs ({@see self::queues()}) : une file absente du niveau
 * n'est pas même mesurée. Le `viewer` ne porte le geste d'aucune file : `queues` est absente de sa réponse.
 *
 * Une file dont la mesure échoue ne fait pas tomber l'accueil : elle sort `unavailable: true` (le front écrit
 * « Compte momentanément indisponible · Réessayer »), et l'erreur est rapportée.
 */
class ConsoleHomeService
{
    /** Les dernières actions de l'équipe. */
    public const TEAM_ACTIONS = 5;

    /** @var list<class-string<ConsoleQueue>> */
    public const QUEUES = [
        PrivacyRequestsQueue::class,
        KycQueue::class,
        PaymentsFailedQueue::class,
        DuplicateRefundsQueue::class,
        WebhooksUnmatchedQueue::class,
        PayoutsToApproveQueue::class,
        UpgradeRequestsQueue::class,
        ModerationQueue::class,
        ConversationReportsQueue::class,
        ProposalsQueue::class,
        FailedJobsQueue::class,
        RadarFollowUpsQueue::class,
        // TCK-3060 — les réponses à lire, les annonces à relire ; et, au seul niveau qui publie, les liens qui expirent.
        RadarRepliesQueue::class,
        RadarToReviewQueue::class,
        RadarClaimsExpiringQueue::class,
    ];

    /** @param  list<ConsoleQueue>|null  $queues  (tests) les files à mesurer ; par défaut {@see self::QUEUES} */
    public function __construct(
        private readonly HealthcheckService $health,
        private readonly AlertTriggerService $alerts,
        private readonly MaintenanceService $maintenance,
        private readonly PlatformMetricsSnapshotter $metrics,
        private readonly ActivityLabels $labels,
        private ?array $queues = null,
    ) {}

    /** @return array<string, mixed> */
    public function for(User $user, CarbonInterface $now): array
    {
        $data = ['generated_at' => BaseResource::instantOnWire($now)];

        if ($user->hasPlatformAbility(PlatformAbility::HealthView)) {
            $data['health'] = $this->health();
        }
        $data['alerts'] = $this->alerts->summary($user);
        $data['maintenance'] = $this->maintenance();

        $queues = $this->queues($user, $now);
        if ($queues !== null) {
            $data['queues'] = $queues;
        }
        if ($user->hasPlatformAbility(PlatformAbility::ReportsView)) {
            $data['month'] = $this->metrics->month($now);
        }
        if ($user->agitEnConsole()) {
            $data['team_actions'] = $this->teamActions();
        }

        return $data;
    }

    /** @return array<string, mixed> */
    private function health(): array
    {
        $snapshot = $this->health->snapshot();
        $probes = collect($snapshot)->filter(fn ($probe): bool => is_array($probe) && array_key_exists('status', $probe));
        $status = (string) ($snapshot['status'] ?? 'ok');

        return [
            'status' => $status,
            'services_total' => $probes->count(),
            'failing' => $probes
                ->filter(fn (array $probe): bool => $probe['status'] !== 'ok')
                ->map(fn (array $probe, string $name): array => ['probe' => $name, 'status' => $probe['status']])
                ->values()->all(),
            // TCK-3071 — dérivé de la SEULE source de « depuis » : le plus ancien `since` des sondes en faute.
            'since' => $status === 'ok' ? null : HealthcheckService::since($snapshot),
            'checked_at' => $snapshot['generated_at'] ?? null,
        ];
    }

    /** @return array{starts_at: ?string, ends_at: ?string, mode: mixed}|null */
    private function maintenance(): ?array
    {
        $window = $this->maintenance->status()['window'] ?? null;

        return is_array($window)
            ? ['starts_at' => $window['starts_at'], 'ends_at' => $window['ends_at'], 'mode' => $window['mode']]
            : null;
    }

    /**
     * Les files que le niveau peut suivre, de la plus urgente à la moins urgente : `deadline` > `high` > `normal` >
     * `low`, puis la plus ancienne d'abord (une file sans « plus ancien » après les autres), puis la clé. `null`
     * quand aucune file ne relève des gestes du niveau.
     *
     * @return list<array<string, mixed>>|null
     */
    private function queues(User $user, CarbonInterface $now): ?array
    {
        $rows = [];
        foreach ($this->queues ?? array_map(fn (string $class): ConsoleQueue => app($class), self::QUEUES) as $queue) {
            $ability = $queue->ability();
            if (! ($ability === null ? $user->agitEnConsole() : $user->hasPlatformAbility($ability))) {
                continue;
            }
            $rows[] = $this->measure($queue, $user, $now);
        }

        return $rows === [] ? null : self::sort($rows);
    }

    /** @return array<string, mixed> */
    private function measure(ConsoleQueue $queue, User $user, CarbonInterface $now): array
    {
        try {
            $m = $queue->measure($user, $now);
        } catch (Throwable $e) {
            report($e);

            return ['key' => $queue->key(), 'count' => null, 'oldest_at' => null, 'due_at' => null, 'amount' => null, 'urgency' => QueueMeasure::NORMAL, 'detail' => null, 'unavailable' => true];
        }

        return [
            'key' => $queue->key(),
            'count' => $m->count,
            'oldest_at' => $m->oldestAt,
            'due_at' => $m->dueAt,
            'amount' => $m->amount,
            ...($m->otherCurrencies === [] ? [] : ['other_currencies' => $m->otherCurrencies]),
            'urgency' => $m->urgency,
            'detail' => $m->detail === [] ? null : $m->detail,
            'unavailable' => false,
        ];
    }

    /**
     * LA règle de tri de « À traiter ».
     *
     * @param  list<array<string, mixed>>  $rows
     * @return list<array<string, mixed>>
     */
    public static function sort(array $rows): array
    {
        usort($rows, fn (array $a, array $b): int => [QueueMeasure::RANK[$a['urgency']], $a['oldest_at'] === null ? 1 : 0, $a['oldest_at'] ?? '', $a['key']]
            <=> [QueueMeasure::RANK[$b['urgency']], $b['oldest_at'] === null ? 1 : 0, $b['oldest_at'] ?? '', $b['key']]);

        return array_values($rows);
    }

    /**
     * Les dernières activités causées par un opérateur (un compte qui tient ou a tenu un profil plateforme), noms
     * résolus par lot ({@see ActivityLabels}) : jamais une classe PHP, jamais « User #3 ».
     *
     * @return list<array<string, mixed>>
     */
    private function teamActions(): array
    {
        // TCK-4104 — les dernières de CHAQUE opérateur, puis les dernières de toutes : l'index (causer, date) répond, là où un
        // `causer_id IN (…)` trié relisait le journal entier.
        $operators = PlatformProfile::query()->select('user_id')->distinct()->toBase();
        $recent = Activity::query()->select('activity_log.id')
            ->where('causer_type', User::class)
            ->whereColumn('causer_id', 'operateurs.user_id')
            ->orderByDesc('created_at')->orderByDesc('id')
            ->limit(self::TEAM_ACTIONS);
        $activities = Activity::query()
            ->whereIn('id', DB::query()->fromSub($operators, 'operateurs')->joinLateral($recent, 'recentes')->select('recentes.id'))
            ->orderByDesc('created_at')->orderByDesc('id')
            ->limit(self::TEAM_ACTIONS)
            ->get();

        return collect($this->labels->resolve($activities))
            ->map(fn (array $line): array => [
                'id' => $line['id'],
                'causer' => $line['causer'],
                'event' => $line['event'],
                'subject' => $line['subject'],
                'at' => $line['at'],
                // TCK-3077 — ce qu'il faut à `PhraseDAction` pour écrire LA MÊME phrase qu'au journal : l'opérateur
                // derrière une consultation, la famille, l'avant → après (tiré des propriétés expurgées).
                'log_name' => $line['log_name'],
                'family' => $line['family'],
                'impersonator' => $line['impersonator'],
                'changes' => $line['changes'],
            ])->values()->all();
    }
}
