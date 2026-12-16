<?php

namespace App\Services\Admin;

use App\Domain\Alerts\AlertableEvents;
use App\Http\Resources\Bases\BaseResource;
use App\Models\Activity;
use App\Models\Agency;
use App\Models\AlertTrigger;
use App\Models\DataExport;
use App\Models\Enums\PlatformAbility;
use App\Models\FeatureFlag;
use App\Models\Integration;
use App\Models\PlatformPayout;
use App\Models\PrivacyRequest;
use App\Models\RadarListing;
use App\Models\Setting;
use App\Models\User;
use App\Services\Audit\PrivacyRequestLabel;
use BackedEnum;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;

/**
 * TCK-3034 (ADR-0142 § 7) — le journal des alertes de la console : lecture, compteur, acquittement.
 *
 * **La portée par niveau vit ICI, et nulle part ailleurs** ({@see self::scoped()}) : l'index, ses totaux de
 * pagination, `summary`, `filter[event]` et `filter[family]` partent tous de la même requête de base. Un
 * déclenchement d'action d'opérateur rejoue le journal d'audit (qui a impersonné qui ; quel reversement), réservé
 * au `super_admin` (ADR-0047 § 1) :
 *
 * | Famille | Lue par |
 * |---|---|
 * | exploitation | tout niveau (`platform.health.view`, le geste de la route) |
 * | radar | `platform.radar.operate` (support et au-dessus) |
 * | argent, securite | `super_admin` seul |
 */
class AlertTriggerService
{
    public const DEFAULT_SINCE_DAYS = 30;

    /**
     * Les sujets dont le libellé se résout côté API — jamais une classe PHP sur le fil. Un sujet hors de cette
     * table sort en `other`, sans libellé.
     *
     * @var array<class-string, string>
     */
    private const SUBJECT_TYPES = [
        User::class => 'user',
        Agency::class => 'agency',
        PlatformPayout::class => 'payout',
        RadarListing::class => 'radar_listing',
        Setting::class => 'setting',
        FeatureFlag::class => 'feature_flag',
        Integration::class => 'integration',
        DataExport::class => 'data_export',
        // TCK-3081 — l'alerte à 3 jours de l'échéance d'une demande de droits.
        PrivacyRequest::class => 'privacy_request',
    ];

    /** @return list<string> les familles que ce niveau lit */
    public function visibleFamilies(User $user): array
    {
        if ($user->agitEnConsole()) {
            return AlertableEvents::families();
        }

        $families = [AlertableEvents::FAMILY_EXPLOITATION];
        if ($user->hasPlatformAbility(PlatformAbility::RadarOperate)) {
            $families[] = AlertableEvents::FAMILY_RADAR;
        }

        return $families;
    }

    /**
     * La requête de base, déjà réduite à la portée de l'appelant.
     *
     * @return Builder<AlertTrigger>
     */
    public function scoped(User $user): Builder
    {
        $query = AlertTrigger::query();
        if ($user->agitEnConsole()) {
            return $query;
        }

        $events = collect($this->visibleFamilies($user))
            ->flatMap(fn (string $family): array => AlertableEvents::ofFamily($family))
            ->values()
            ->all();

        return $query->whereIn('event', $events);
    }

    /**
     * @param  array{family?: string|null, state?: string|null, event?: string|null, since?: string|null}  $filters
     * @return Builder<AlertTrigger>
     */
    public function filtered(User $user, array $filters): Builder
    {
        $query = $this->scoped($user);

        if (($filters['family'] ?? null) !== null) {
            $query->whereIn('event', AlertableEvents::ofFamily($filters['family']));
        }
        if (($filters['event'] ?? null) !== null) {
            $query->where('event', $filters['event']);
        }
        match ($filters['state'] ?? null) {
            AlertTrigger::STATE_TO_SEE => $query->whereNull('resolved_at')->whereNull('acknowledged_at'),
            AlertTrigger::STATE_SEEN => $query->whereNull('resolved_at')->whereNotNull('acknowledged_at'),
            AlertTrigger::STATE_RESOLVED => $query->whereNotNull('resolved_at'),
            default => null,
        };

        $since = ($filters['since'] ?? null) !== null
            ? Carbon::parse($filters['since'])->startOfDay()
            : now()->subDays(self::DEFAULT_SINCE_DAYS);

        return $query->where('triggered_at', '>=', $since);
    }

    /**
     * @param  array{family?: string|null, state?: string|null, event?: string|null, since?: string|null}  $filters
     * @param  list<string>  $includes
     */
    public function paginate(User $user, array $filters, array $includes, bool $ascending, int $perPage): LengthAwarePaginator
    {
        $page = $this->filtered($user, $filters)
            ->with(array_values(array_intersect($includes, ['deliveries', 'acknowledgedBy'])))
            ->orderBy('triggered_at', $ascending ? 'asc' : 'desc')
            ->orderBy('id', $ascending ? 'asc' : 'desc')
            ->paginate($perPage);

        $this->hydrate($page->getCollection());

        return $page;
    }

    /** @return array{to_see: int, latest: array{id: int, event: string, family: string, triggered_at: string|null}|null} */
    public function summary(User $user): array
    {
        $toSee = $this->filtered($user, ['state' => AlertTrigger::STATE_TO_SEE]);
        $latest = (clone $toSee)->orderByDesc('triggered_at')->orderByDesc('id')->first();

        return [
            'to_see' => $toSee->count(),
            'latest' => $latest === null ? null : [
                'id' => $latest->id,
                'event' => $latest->event,
                'family' => AlertableEvents::family($latest->event),
                'triggered_at' => BaseResource::instantOnWire($latest->triggered_at),
            ],
        ];
    }

    /**
     * Idempotent : un déclenchement déjà vu garde son premier `acknowledged_by` et son premier instant.
     */
    public function acknowledge(AlertTrigger $trigger, User $actor): AlertTrigger
    {
        $updated = AlertTrigger::query()
            ->whereKey($trigger->id)
            ->whereNull('acknowledged_at')
            ->update(['acknowledged_at' => now(), 'acknowledged_by_id' => $actor->id, 'updated_at' => now()]);

        if ($updated > 0) {
            $this->audit($actor, ['alert_trigger_id' => $trigger->id, 'event' => $trigger->event], $trigger);
        }

        $trigger = $trigger->refresh()->load(['deliveries', 'acknowledgedBy']);
        $this->hydrate(new Collection([$trigger]));

        return $trigger;
    }

    /**
     * Marque vus les déclenchements ouverts (ni vus, ni réglés) que désignent les filtres. Le `super_admin` seul
     * l'appelle : il voit tout, aucune portée à appliquer au-delà des filtres.
     *
     * @param  array{family?: string|null, state?: string|null, event?: string|null, since?: string|null}  $filters
     */
    public function acknowledgeAll(User $actor, array $filters): int
    {
        $count = $this->filtered($actor, $filters)
            ->whereNull('acknowledged_at')
            ->whereNull('resolved_at')
            ->update(['acknowledged_at' => now(), 'acknowledged_by_id' => $actor->id, 'updated_at' => now()]);

        if ($count > 0) {
            $this->audit($actor, ['count' => $count, 'filter' => array_filter($filters, fn ($v) => $v !== null)]);
        }

        return $count;
    }

    /**
     * Le causeur de l'activité (`actor`) et le libellé du sujet, chargés en une requête par type — jamais une par
     * ligne. Posés en relations non persistées que la ressource lit.
     *
     * @param  Collection<int, AlertTrigger>  $triggers
     */
    public function hydrate(Collection $triggers): void
    {
        $activities = Activity::query()
            ->whereIn('id', $triggers->pluck('activity_id')->filter()->unique()->values())
            ->get(['id', 'causer_type', 'causer_id'])
            ->keyBy('id');
        $causerIds = $activities->where('causer_type', User::class)->pluck('causer_id')->unique()->values();
        $causers = User::withTrashed()->whereIn('id', $causerIds)->get(['id', 'first_name', 'last_name'])->keyBy('id');

        $subjects = [];
        foreach ($triggers->whereNotNull('subject_type')->groupBy('subject_type') as $type => $group) {
            if (! array_key_exists($type, self::SUBJECT_TYPES)) {
                continue;
            }
            $query = $type::query();
            if (in_array(SoftDeletes::class, class_uses_recursive($type), true)) {
                $query->withTrashed();
            }
            $subjects[$type] = $query->whereIn((new $type)->getKeyName(), $group->pluck('subject_id')->unique()->values())->get()->keyBy('id');
        }

        foreach ($triggers as $trigger) {
            $activity = $activities->get($trigger->activity_id);
            $actor = null;
            // Une alerte d'exploitation n'a pas d'auteur : le planificateur, ou l'opérateur dont la requête
            // l'a écrite par hasard.
            if ($activity !== null && $activity->causer_type === User::class
                && AlertableEvents::family($trigger->event) !== AlertableEvents::FAMILY_EXPLOITATION) {
                $actor = $causers->get($activity->causer_id);
            }
            $trigger->setRelation('actorUser', $actor);

            $model = $trigger->subject_type !== null ? ($subjects[$trigger->subject_type] ?? collect())->get($trigger->subject_id) : null;
            $trigger->setAttribute('subject_summary', $trigger->subject_type === null ? null : [
                'type' => self::SUBJECT_TYPES[$trigger->subject_type] ?? 'other',
                'id' => $trigger->subject_id,
                'label' => $model === null ? null : $this->label($model),
            ]);
        }
    }

    private function label(object $model): ?string
    {
        $text = fn (mixed $value): ?string => $value instanceof BackedEnum ? (string) $value->value : ($value === null ? null : (string) $value);

        return match (true) {
            $model instanceof User => $model->full_name !== '' ? $model->full_name : null,
            $model instanceof Agency => $text($model->name),
            $model instanceof PlatformPayout => trim(($model->period_start?->toDateString() ?? '').' – '.($model->period_end?->toDateString() ?? ''), ' –') ?: null,
            $model instanceof RadarListing => trim(($text($model->source_site) ?? '').' #'.$model->id),
            $model instanceof Setting, $model instanceof FeatureFlag => $text($model->key),
            $model instanceof Integration => $text($model->provider),
            // TCK-3081 — le type et la date de réception, jamais le nom ni le contact du demandeur.
            $model instanceof PrivacyRequest => PrivacyRequestLabel::of($model),
            default => null,
        };
    }

    /** @param  array<string, mixed>  $properties */
    private function audit(User $actor, array $properties, ?AlertTrigger $trigger = null): void
    {
        $log = activity('Admin')->causedBy($actor)->withProperties($properties)->event('super_admin_alert_acknowledged');
        if ($trigger !== null) {
            $log->performedOn($trigger);
        }
        $log->log('Alerte marquée vue');
    }
}
