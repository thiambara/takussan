<?php

namespace App\Services\Admin;

use App\Exceptions\ApiError;
use App\Http\Resources\Bases\BaseResource;
use App\Models\Agency;
use App\Models\DuplicateSuspicion;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\ReviewStatus;
use App\Models\ModerationClaim;
use App\Models\Property;
use App\Models\PropertyReport;
use App\Models\Review;
use App\Models\User;
use App\Services\Property\PropertyModerationService;
use App\Services\Review\ReviewModerationService;
use Illuminate\Database\DeadlockException;
use Illuminate\Database\DetectsConcurrencyErrors;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\Query\Builder;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Spatie\Activitylog\Models\Activity;
use Throwable;

class UnifiedModerationService
{
    use DetectsConcurrencyErrors;

    public function __construct(
        private readonly PropertyModerationService $propertyModeration,
        private readonly ReviewModerationService $reviewModeration,
        private readonly ModerationDossierPresenter $dossierPresenter,
    ) {}

    /** TCK-3050 — un dossier est EN RETARD quand sa plus ancienne source ouverte a plus de 7 jours. */
    public const OVERDUE_DAYS = 7;

    public const DOSSIER_SORTS = ['oldest', '-oldest', 'flagged', 'suspicious'];

    /** Le filtre « Source » de l'onglet Biens : la colonne de compte qui le porte. */
    private const SOURCE_COUNT_COLUMNS = [
        'pending_review' => 'pending_review_count',
        'report' => 'reports_count',
        'duplicate' => 'duplicates_count',
    ];

    /**
     * TCK-3050 — la file en DOSSIERS : un par objet jugé (un bien, toutes ses sources ouvertes ; un
     * avis). Le regroupement se fait en SQL sur l'union des sources : une requête pour la page, une
     * pour ses sources, puis l'hydratation en lots ({@see ModerationDossierPresenter}).
     *
     * @param  array<string,mixed>  $filters
     */
    public function paginateDossiers(array $filters = [], string $sort = 'oldest', int $perPage = 20): LengthAwarePaginator
    {
        $query = $this->dossierQuery($filters);

        match ($sort) {
            '-oldest' => $query->orderByDesc('oldest_at'),
            'flagged' => $query->orderByRaw('(reports_count > 0 OR review_reported) DESC')->orderBy('oldest_at'),
            'suspicious' => $query->orderByDesc('suspicious')->orderBy('oldest_at'),
            default => $query->orderBy('oldest_at'),
        };

        $paginator = $query->orderBy('type')->orderBy('subject_id')->paginate(max(1, min($perPage, 100)));
        $rows = $paginator->getCollection();

        $propertyIds = $rows->where('type', 'property')->pluck('subject_id')->all();
        $reviewIds = $rows->where('type', 'review')->pluck('subject_id')->all();
        $sources = $rows->isEmpty() ? collect() : DB::query()->fromSub($this->unionQuery(self::asksHidden($filters)), 'moderation_items')
            ->where(fn (Builder $w) => $w
                ->where(fn (Builder $p) => $p->where('type', 'property')->whereIn('subject_id', $propertyIds ?: [0]))
                ->orWhere(fn (Builder $r) => $r->where('type', 'review')->whereIn('subject_id', $reviewIds ?: [0])))
            ->orderBy('reported_at')
            ->orderBy('source_id')
            ->get();

        $paginator->setCollection($this->dossierPresenter->present($rows, $sources));

        return $paginator;
    }

    /**
     * TCK-3050 — les compteurs de la file de dossiers : `counts` par onglet (tous les filtres sauf
     * l'onglet lui-même, pour que chaque onglet porte son compte), `overdue` sur la file filtrée
     * ENTIÈRE (pas la page), et la dernière décision lue au journal.
     *
     * @param  array<string,mixed>  $filters
     * @return array{counts:array{property:int,review:int},overdue:int,last_decision:array<string,mixed>|null}
     */
    public function dossierMeta(array $filters = []): array
    {
        return [
            'counts' => $this->countDossiers($filters),
            'overdue' => $this->dossierQuery($filters)
                // TCK-3674 — un avis masqué est tranché : il n'attend personne.
                ->when(self::asksHidden($filters), fn (Builder $q) => $q->where('type', '<>', 'review'))
                ->where('oldest_at', '<', now()->subDays(self::OVERDUE_DAYS))
                ->count(),
            'last_decision' => $this->lastDecision(),
        ];
    }

    /**
     * TCK-3050 — le nombre de DOSSIERS par onglet, sous les filtres donnés (l'onglet `type` mis à
     * part). Le calcul que l'accueil de la console (TCK-3038, file `moderation`) lit.
     *
     * @param  array<string,mixed>  $filters
     * @return array{property:int,review:int}
     */
    public function countDossiers(array $filters = []): array
    {
        $counts = $this->dossierQuery($filters, byType: false)
            ->reorder()
            ->select('type')
            ->selectRaw('COUNT(*) as aggregate')
            ->groupBy('type')
            ->pluck('aggregate', 'type');

        return [
            'property' => (int) ($counts['property'] ?? 0),
            'review' => (int) ($counts['review'] ?? 0),
        ];
    }

    /** TCK-3038 — le signalement le plus ancien de la file (le « plus ancien » de la file `moderation` de l'accueil). */
    public function oldestDossierAt(): ?string
    {
        $oldest = $this->dossierQuery([], byType: false)->reorder()->min('oldest_at');

        return $oldest === null ? null : (string) $oldest;
    }

    /**
     * Les dossiers de la file : l'union des sources, groupée par objet jugé, puis filtrée.
     * `filter[source]` ne porte que sur les biens, `filter[status]` que sur les avis : chacun est le
     * filtre d'un onglet et laisse passer l'autre type.
     *
     * @param  array<string,mixed>  $filters
     */
    private function dossierQuery(array $filters, bool $byType = true): Builder
    {
        $grouped = DB::query()->fromSub($this->unionQuery(self::asksHidden($filters)), 'moderation_items')
            ->select('type', 'subject_id')
            ->selectRaw('MIN(reported_at) as oldest_at')
            ->selectRaw('MAX(agency_id) as agency_id')
            ->selectRaw("COUNT(*) FILTER (WHERE source_type = 'property') as pending_review_count")
            ->selectRaw("COUNT(*) FILTER (WHERE source_type = 'property_report') as reports_count")
            ->selectRaw("COUNT(*) FILTER (WHERE source_type = 'suspected_duplicate') as duplicates_count")
            ->selectRaw("BOOL_OR(source_type = 'review' AND status = 'flagged') as review_reported")
            ->selectRaw("BOOL_OR(source_type = 'review' AND status = 'pending') as review_pending")
            ->selectRaw('BOOL_OR(suspicious) as suspicious')
            ->groupBy('type', 'subject_id');

        $query = DB::query()->fromSub($grouped, 'dossiers');

        if ($byType && ($type = $filters['type'] ?? null)) {
            $query->where('type', $type);
        }

        if ($agencyId = $filters['agency_id'] ?? null) {
            $query->where('agency_id', (int) $agencyId);
        }

        if ($column = self::SOURCE_COUNT_COLUMNS[$filters['source'] ?? ''] ?? null) {
            $query->where(fn (Builder $w) => $w->where('type', '<>', 'property')->orWhere($column, '>', 0));
        }

        // `hidden` : l'union n'a lu que des avis masqués, il n'y a plus rien à écarter.
        if (($status = $filters['status'] ?? null) && ! self::asksHidden($filters)) {
            $column = $status === 'flagged' ? 'review_reported' : 'review_pending';
            $query->where(fn (Builder $w) => $w->where('type', '<>', 'review')->orWhere($column, true));
        }

        return $query;
    }

    /** @param  array<string,mixed>  $filters */
    private static function asksHidden(array $filters): bool
    {
        return ($filters['status'] ?? null) === 'hidden';
    }

    /** @return array{by:array{id:int,name:string}|null,at:string|null}|null */
    private function lastDecision(): ?array
    {
        $activity = Activity::query()
            ->where('event', 'super_admin_moderation_decision')
            ->latest('id')
            ->with('causer')
            ->first();

        if ($activity === null) {
            return null;
        }

        $causer = $activity->causer;

        return [
            'by' => $causer instanceof User ? ['id' => $causer->id, 'name' => $causer->nameWithoutContact()] : null,
            'at' => BaseResource::instantOnWire($activity->created_at),
        ];
    }

    /**
     * TCK-597 (ADR-0054 §6) — un avis est SUSPECT quand l'un de ces faits se mesure à la lecture :
     * une rafale (≥ 3 avis sur le même sujet à ± 24 h), un compte récent (inscrit moins de 7 jours
     * avant le dépôt), une empreinte d'adresse partagée avec un autre auteur sur le même sujet. Le
     * drapeau sert au TRI de la file ; il ne déclenche rien.
     */
    public const SUSPICIOUS_BURST_SQL = <<<'SQL'
        (SELECT COUNT(*) FROM reviews rb
            WHERE rb.reviewable_type = r.reviewable_type AND rb.reviewable_id = r.reviewable_id
              AND rb.deleted_at IS NULL
              AND rb.created_at BETWEEN r.created_at - INTERVAL '24 hours' AND r.created_at + INTERVAL '24 hours') >= 3
        SQL;

    public const SUSPICIOUS_NEW_ACCOUNT_SQL = <<<'SQL'
        EXISTS (SELECT 1 FROM users ua WHERE ua.id = r.author_id AND ua.created_at > r.created_at - INTERVAL '7 days')
        SQL;

    public const SUSPICIOUS_SHARED_IP_SQL = <<<'SQL'
        EXISTS (SELECT 1 FROM reviews ri
            WHERE ri.reviewable_type = r.reviewable_type AND ri.reviewable_id = r.reviewable_id
              AND ri.author_id <> r.author_id AND ri.deleted_at IS NULL
              AND r.metadata->>'ip_hash' IS NOT NULL AND ri.metadata->>'ip_hash' = r.metadata->>'ip_hash')
        SQL;

    /**
     * TCK-3050 — les trois faits, un par code, pour que le dossier d'un avis dise LEQUEL le rend
     * suspect (`suspicious.signals`). Le drapeau de la file en est la disjonction.
     */
    public const SUSPICIOUS_SIGNALS = [
        'burst' => self::SUSPICIOUS_BURST_SQL,
        'new_account' => self::SUSPICIOUS_NEW_ACCOUNT_SQL,
        'shared_ip' => self::SUSPICIOUS_SHARED_IP_SQL,
    ];

    public const SUSPICIOUS_REVIEW_SQL = '('.self::SUSPICIOUS_BURST_SQL.') OR ('.self::SUSPICIOUS_NEW_ACCOUNT_SQL.') OR ('.self::SUSPICIOUS_SHARED_IP_SQL.')';

    /**
     * @param  array<string,mixed>  $filters
     */
    public function paginate(array $filters = [], string $sort = '-reported_at', int $perPage = 20): LengthAwarePaginator
    {
        $query = $this->filteredQuery($filters);

        $direction = str_starts_with($sort, '-') ? 'desc' : 'asc';
        $column = ltrim($sort, '-');
        if (! in_array($column, ['reported_at', 'created_at'], true)) {
            $column = 'reported_at';
            $direction = 'desc';
        }

        $paginator = $query
            ->orderByDesc('suspicious')
            ->orderBy($column, $direction)
            ->orderBy('source_id', 'desc')
            ->paginate(max(1, min($perPage, 100)));

        $paginator->setCollection($this->hydrateItems($paginator->getCollection()));

        return $paginator;
    }

    /**
     * P199.02 (TCK-2165) — le compte par type de TOUTE la file, sous le même filtre que la liste :
     * les tuiles « Biens » et « Avis » comptaient les lignes de la page. Chaque type est présent,
     * à zéro s'il n'a aucun élément.
     *
     * @param  array<string,mixed>  $filters
     * @return array{property:int,review:int}
     */
    public function countsByType(array $filters = []): array
    {
        $counts = $this->filteredQuery($filters)
            ->select('type')
            ->selectRaw('COUNT(*) as aggregate')
            ->groupBy('type')
            ->pluck('aggregate', 'type');

        return [
            'property' => (int) ($counts['property'] ?? 0),
            'review' => (int) ($counts['review'] ?? 0),
        ];
    }

    /**
     * La file unifiée, filtrée par type, statut et agence : la liste et ses comptes la lisent.
     *
     * @param  array<string,mixed>  $filters
     */
    private function filteredQuery(array $filters): Builder
    {
        $query = DB::query()->fromSub($this->unionQuery(), 'moderation_items');

        if ($type = $filters['type'] ?? null) {
            $query->where('type', $type);
        }

        if ($status = $filters['status'] ?? null) {
            $query->where('status', $status);
        }

        if ($agencyId = $filters['agency_id'] ?? null) {
            $query->where('agency_id', (int) $agencyId);
        }

        return $query;
    }

    /**
     * TCK-597 (ADR-0043 §4) — les décisions valides PAR TYPE d'élément. Avant, `hide`/`remove` sur
     * un bien en attente tombaient dans `reject`, et toute décision sur un signalement posait
     * `resolved_at` sans toucher l'annonce.
     */
    public const DECISIONS = [
        'property' => ['approve', 'reject'],
        'property_report' => ['hide', 'remove', 'reject'],
        'review' => ['approve', 'hide', 'remove'],
        'suspected_duplicate' => ['hide', 'reject'],
    ];

    /** TCK-3674 (ADR-0043 amendé le 2026-12-25) — la seule décision d'un avis MASQUÉ, et de lui seul. */
    public const HIDDEN_REVIEW_DECISIONS = ['republish'];

    /**
     * Les décisions offertes par une source de la file, selon son état.
     *
     * @return list<string>
     */
    public static function decisionsFor(string $sourceType, string $status): array
    {
        return $sourceType === 'review' && $status === 'hidden'
            ? self::HIDDEN_REVIEW_DECISIONS
            : self::DECISIONS[$sourceType] ?? [];
    }

    /**
     * TCK-597 (ADR-0043 §7) — aucune décision ne se joue deux fois. La ligne source est verrouillée
     * (la ligne, jamais un agrégat : piège PostgreSQL n° 2), puis : déjà tranchée → 409
     * `moderation.already_decided` ; tenue par un autre modérateur dont la prise court encore →
     * 409 `moderation.claimed_by_other`. La prise est rendue avec la décision.
     *
     * @return array<string,mixed>
     */
    public function decide(string $queueId, User $actor, string $decision, ?string $reason, ?string $reasonCode = null): array
    {
        [$sourceType, $sourceId] = $this->parseQueueId($queueId);

        abort_code_unless(
            in_array($decision, self::DECISIONS[$sourceType] ?? [], true)
                || in_array($decision, self::decisionsFor($sourceType, 'hidden'), true),
            422,
            'moderation.decision_invalid_for_type'
        );

        try {
            return $this->decideLocked($queueId, $sourceType, $sourceId, $actor, $decision, $reason, $reasonCode);
        } catch (Throwable $e) {
            // verif-597 M1 — un interblocage résiduel (40P01) n'est pas une panne : un autre
            // modérateur agit sur le même bien. 409, jamais 500.
            abort_code_if(
                $e instanceof DeadlockException || $this->causedByConcurrencyError($e),
                409,
                'moderation.concurrent_decision'
            );

            throw $e;
        }
    }

    /** @return array<string,mixed> */
    private function decideLocked(string $queueId, string $sourceType, int $sourceId, User $actor, string $decision, ?string $reason, ?string $reasonCode): array
    {
        return DB::transaction(function () use ($queueId, $sourceType, $sourceId, $actor, $decision, $reason, $reasonCode): array {
            abort_code_unless($this->lockSource($sourceType, $sourceId, $decision), 409, 'moderation.already_decided');
            [$subjectType, $subjectId] = $this->subjectOf($sourceType, $sourceId);
            $dossierKey = self::dossierKey($subjectType, $subjectId);
            $this->assertNotClaimedByOther([$queueId, $dossierKey], $actor);
            $openBefore = $this->openSourceKeysOf($subjectType, $subjectId);

            $subject = match ($sourceType) {
                'property' => $this->decideProperty(Property::findOrFail($sourceId), $actor, $decision, $reason ?? $reasonCode),
                'property_report' => $this->decidePropertyReport(PropertyReport::findOrFail($sourceId), $actor, $decision, $reason, $reasonCode),
                'review' => $this->decideReview(Review::findOrFail($sourceId), $actor, $decision, $reason, $reasonCode),
                'suspected_duplicate' => $this->propertyModeration->resolveDuplicate(DuplicateSuspicion::findOrFail($sourceId), $actor, $decision, $reason, $reasonCode),
            };

            // TCK-3050 — une décision vaut pour l'OBJET : ce qu'elle a fermé, la source décidée et
            // les sources sœurs, se lit en comparant les sources ouvertes avant et après.
            $openAfter = $this->openSourceKeysOf($subjectType, $subjectId);
            $closed = array_values(array_unique([$queueId, ...array_diff($openBefore, $openAfter)]));

            ModerationClaim::query()
                ->whereIn('item_key', $openAfter === [] ? [...$closed, $dossierKey] : $closed)
                ->delete();

            activity('Admin')
                ->performedOn($subject)
                ->causedBy($actor)
                ->withProperties([
                    'decision' => $decision,
                    'subject_type' => $subject->getMorphClass(),
                    'subject_id' => $subject->getKey(),
                    'reason' => $reason,
                    'reason_code' => $reasonCode,
                    'moderation_item_id' => $queueId,
                    'moderation_dossier' => $dossierKey,
                    'closed' => $closed,
                ])
                ->event('super_admin_moderation_decision')
                ->log('Décision de modération super-admin');

            return [
                'id' => $queueId,
                'decision' => $decision,
                'subject_type' => $subject->getMorphClass(),
                'subject_id' => $subject->getKey(),
                'dossier' => $dossierKey,
                'closed' => $closed,
            ];
        });
    }

    /**
     * TCK-597 (ADR-0043 §7) — une décision et un motif communs à au plus 50 éléments. Chaque
     * élément est tranché dans SA transaction : un élément déjà tranché ou tenu par un autre
     * n'annule pas les autres, il est rendu en échec avec son code.
     *
     * @param  list<string>  $queueIds
     * @return list<array<string,mixed>>
     */
    public function decideBatch(array $queueIds, User $actor, string $decision, ?string $reason, ?string $reasonCode = null): array
    {
        // TCK-3050 — une décision vaut pour l'objet : une source déjà fermée par un élément
        // précédent du MÊME lot (quatre soupçons d'un bien masqué) est rendue réussie, avec l'élément
        // qui l'a fermée, au lieu d'un 409 `already_decided` trompeur.
        $closedBy = [];

        return collect($queueIds)->unique()->values()->map(function (string $queueId) use ($actor, $decision, $reason, $reasonCode, &$closedBy): array {
            if (isset($closedBy[$queueId])) {
                return ['id' => $queueId, 'ok' => true, 'decision' => $decision, 'closed_by' => $closedBy[$queueId]];
            }

            try {
                $result = $this->decide($queueId, $actor, $decision, $reason, $reasonCode);
                foreach ($result['closed'] as $closed) {
                    $closedBy[$closed] ??= $queueId;
                }

                return ['ok' => true] + $result;
            } catch (ApiError $e) {
                return ['id' => $queueId, 'ok' => false, 'status' => $e->getStatusCode(), 'code' => $e->errorCode];
            } catch (ModelNotFoundException) {
                return ['id' => $queueId, 'ok' => false, 'status' => 404, 'code' => 'http.not_found'];
            } catch (ValidationException) {
                return ['id' => $queueId, 'ok' => false, 'status' => 422, 'code' => 'moderation.item_id_invalid'];
            }
        })->all();
    }

    /**
     * TCK-597 (ADR-0043 §7) — prendre en charge un élément pour {@see ModerationClaim::DURATION_MINUTES}
     * minutes. Reprendre sa propre prise la prolonge ; une prise expirée d'un autre est reprise.
     */
    public function claim(string $queueId, User $actor): ModerationClaim
    {
        // TCK-3050 — une clé de DOSSIER (`subject:property:12`) se prend comme une clé de source :
        // la prise protège alors toutes les sources de l'objet.
        $dossier = self::parseDossierKey($queueId);
        [$sourceType, $sourceId] = $dossier === null ? $this->parseQueueId($queueId) : [null, null];

        return DB::transaction(function () use ($queueId, $dossier, $sourceType, $sourceId, $actor): ModerationClaim {
            abort_code_unless(
                $dossier === null ? $this->lockSource($sourceType, $sourceId) : $this->lockSubject(...$dossier),
                409,
                'moderation.already_decided'
            );

            $now = now();
            // Deux prises simultanées : l'unicité de `item_key` en garde une, la relecture
            // verrouillée départage (une exception attendue n'est pas un mécanisme de contrôle).
            ModerationClaim::query()->insertOrIgnore([
                'item_key' => $queueId,
                'claimed_by_id' => $actor->id,
                'claimed_at' => $now,
                'expires_at' => $now->copy()->addMinutes(ModerationClaim::DURATION_MINUTES),
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            $claim = ModerationClaim::query()->where('item_key', $queueId)->lockForUpdate()->firstOrFail();
            abort_code_if(
                $claim->claimed_by_id !== $actor->id && $claim->isActive(),
                409,
                'moderation.claimed_by_other'
            );

            $claim->forceFill([
                'claimed_by_id' => $actor->id,
                'claimed_at' => $now,
                'expires_at' => $now->copy()->addMinutes(ModerationClaim::DURATION_MINUTES),
            ])->save();

            return $claim->load('claimedBy');
        });
    }

    /** Rendre sa prise. Celle d'un autre, encore active, ne se rend pas : 409. */
    public function release(string $queueId, User $actor): void
    {
        if (self::parseDossierKey($queueId) === null) {
            $this->parseQueueId($queueId);
        }

        DB::transaction(function () use ($queueId, $actor): void {
            $claim = ModerationClaim::query()->where('item_key', $queueId)->lockForUpdate()->first();
            if ($claim === null) {
                return;
            }

            abort_code_if(
                $claim->claimed_by_id !== $actor->id && $claim->isActive(),
                409,
                'moderation.claim_not_held'
            );

            $claim->delete();
        });
    }

    /**
     * Verrouille la ligne source et dit si l'élément est encore OUVERT. Absente : 404. « Republier » attend, elle, un avis
     * MASQUÉ (TCK-3674).
     *
     * verif-597 M1 — les verrous se prennent dans UN ordre, **le bien d'abord**, puis la source.
     * `resolveReport` verrouille le bien puis tous ses signalements ouverts : prendre le
     * signalement avant le bien inversait l'ordre entre deux décisions sur deux signalements du
     * même bien, et PostgreSQL rompait le cycle en 40P01.
     */
    private function lockSource(string $sourceType, int $sourceId, ?string $decision = null): bool
    {
        $parentId = match ($sourceType) {
            'property_report' => PropertyReport::query()->whereKey($sourceId)->value('property_id'),
            'suspected_duplicate' => DuplicateSuspicion::query()->whereKey($sourceId)->value('property_id'),
            default => null,
        };
        if ($parentId !== null) {
            Property::withTrashed()->whereKey($parentId)->lockForUpdate()->first();
        }

        return match ($sourceType) {
            'property' => (function () use ($sourceId): bool {
                $property = Property::withTrashed()->whereKey($sourceId)->lockForUpdate()->firstOrFail();

                return ! $property->trashed() && $property->status === PropertyStatus::PendingReview;
            })(),
            'property_report' => PropertyReport::query()->whereKey($sourceId)->lockForUpdate()->firstOrFail()->resolved_at === null,
            'suspected_duplicate' => DuplicateSuspicion::query()->whereKey($sourceId)->lockForUpdate()->firstOrFail()->resolved_at === null,
            'review' => (function () use ($sourceId, $decision): bool {
                $review = Review::withTrashed()->whereKey($sourceId)->lockForUpdate()->firstOrFail();
                $expected = in_array($decision, self::HIDDEN_REVIEW_DECISIONS, true)
                    ? [ReviewStatus::Rejected]
                    : [ReviewStatus::Pending, ReviewStatus::Reported];

                return ! $review->trashed() && in_array($review->status, $expected, true);
            })(),
        };
    }

    /**
     * TCK-3050 — la prise de la SOURCE et celle de son DOSSIER protègent toutes deux la décision :
     * un dossier tenu par un autre l'est pour chacune de ses sources.
     *
     * @param  list<string>  $keys
     */
    private function assertNotClaimedByOther(array $keys, User $actor): void
    {
        $claims = ModerationClaim::query()->whereIn('item_key', $keys)->orderBy('id')->lockForUpdate()->get();

        abort_code_if(
            $claims->contains(fn (ModerationClaim $claim): bool => $claim->isActive() && $claim->claimed_by_id !== $actor->id),
            409,
            'moderation.claimed_by_other'
        );
    }

    /** TCK-3050 — la clé du dossier d'un objet jugé : `subject:property:12`, `subject:review:7`. */
    public static function dossierKey(string $subjectType, int $subjectId): string
    {
        return "subject:{$subjectType}:{$subjectId}";
    }

    /** @return array{0:string,1:int}|null */
    public static function parseDossierKey(string $key): ?array
    {
        if (preg_match('/^subject:(property|review):(\d+)$/', $key, $m) !== 1) {
            return null;
        }

        return [$m[1], (int) $m[2]];
    }

    /**
     * L'objet jugé d'une source : le bien d'un signalement ou d'un soupçon, l'avis lui-même.
     *
     * @return array{0:string,1:int}
     */
    private function subjectOf(string $sourceType, int $sourceId): array
    {
        return match ($sourceType) {
            'property' => ['property', $sourceId],
            'property_report' => ['property', (int) PropertyReport::query()->whereKey($sourceId)->value('property_id')],
            'suspected_duplicate' => ['property', (int) DuplicateSuspicion::query()->whereKey($sourceId)->value('property_id')],
            'review' => ['review', $sourceId],
        };
    }

    /**
     * Les clés des sources OUVERTES d'un objet, aux mêmes conditions que {@see unionQuery()} : un
     * bien supprimé n'a plus de source ouverte.
     *
     * @return list<string>
     */
    private function openSourceKeysOf(string $subjectType, int $subjectId): array
    {
        if ($subjectType === 'review') {
            $open = Review::query()->whereKey($subjectId)
                ->whereIn('status', [ReviewStatus::Pending->value, ReviewStatus::Reported->value])
                ->exists();

            return $open ? ["review:{$subjectId}"] : [];
        }

        $property = Property::query()->whereKey($subjectId)->first(['id', 'status']);
        if ($property === null) {
            return [];
        }

        return [
            ...($property->status === PropertyStatus::PendingReview ? ["property:{$subjectId}"] : []),
            ...PropertyReport::query()->where('property_id', $subjectId)->whereNull('resolved_at')->orderBy('id')
                ->pluck('id')->map(fn ($id) => 'property_report:'.$id)->all(),
            ...DuplicateSuspicion::query()->where('property_id', $subjectId)->whereNull('resolved_at')->orderBy('id')
                ->pluck('id')->map(fn ($id) => 'suspected_duplicate:'.$id)->all(),
        ];
    }

    /** Verrouille l'objet d'un dossier (le bien d'abord, ADR-0043 § 7) et dit s'il porte une source ouverte. Absent : 404. */
    private function lockSubject(string $subjectType, int $subjectId): bool
    {
        if ($subjectType === 'property') {
            Property::withTrashed()->whereKey($subjectId)->lockForUpdate()->firstOrFail();
        } else {
            Review::withTrashed()->whereKey($subjectId)->lockForUpdate()->firstOrFail();
        }

        return $this->openSourceKeysOf($subjectType, $subjectId) !== [];
    }

    /** @param  bool  $hiddenReviews  les avis MASQUÉS au lieu des avis ouverts (`filter[status]=hidden`, TCK-3674) */
    private function unionQuery(bool $hiddenReviews = false): mixed
    {
        $properties = DB::table('properties as p')
            ->selectRaw("'property' as source_type")
            ->selectRaw('p.id as source_id')
            ->selectRaw("'property' as type")
            ->selectRaw("'pending' as status")
            ->selectRaw("'property' as subject_type")
            ->selectRaw('p.id as subject_id')
            ->selectRaw('p.agency_id as agency_id')
            ->selectRaw('p.user_id as reporter_id')
            // TCK-3050 — un CODE, jamais un texte écrit par l'API (principe n° 5).
            ->selectRaw("COALESCE(p.rejection_reason, 'pending_review') as reason")
            ->selectRaw("'pending_review' as reason_code")
            ->selectRaw('NULL::text as details')
            ->selectRaw('COALESCE(p.submitted_at, p.created_at) as reported_at')
            ->selectRaw('p.created_at as created_at')
            ->selectRaw('false as suspicious')
            ->where('p.status', PropertyStatus::PendingReview->value)
            ->whereNull('p.deleted_at');

        $propertyReports = DB::table('property_reports as pr')
            ->join('properties as p', 'p.id', '=', 'pr.property_id')
            ->selectRaw("'property_report' as source_type")
            ->selectRaw('pr.id as source_id')
            ->selectRaw("'property' as type")
            ->selectRaw("'flagged' as status")
            ->selectRaw("'property' as subject_type")
            ->selectRaw('p.id as subject_id')
            ->selectRaw('p.agency_id as agency_id')
            ->selectRaw('pr.reporter_user_id as reporter_id')
            ->selectRaw('COALESCE(pr.details, pr.reason) as reason')
            ->selectRaw('pr.reason as reason_code')
            ->selectRaw('pr.details as details')
            ->selectRaw('pr.created_at as reported_at')
            ->selectRaw('pr.created_at as created_at')
            ->selectRaw('false as suspicious')
            ->whereNull('pr.resolved_at')
            ->whereNull('p.deleted_at');

        // TCK-597 (ADR-0054 §5) — une suspicion de doublon : le bien soupçonné est le sujet.
        $duplicates = DB::table('duplicate_suspicions as ds')
            ->join('properties as p', 'p.id', '=', 'ds.property_id')
            ->selectRaw("'suspected_duplicate' as source_type")
            ->selectRaw('ds.id as source_id')
            ->selectRaw("'property' as type")
            ->selectRaw("'flagged' as status")
            ->selectRaw("'property' as subject_type")
            ->selectRaw('p.id as subject_id')
            ->selectRaw('p.agency_id as agency_id')
            ->selectRaw('NULL::bigint as reporter_id')
            ->selectRaw('ds.signal as reason')
            ->selectRaw('ds.signal as reason_code')
            ->selectRaw('NULL::text as details')
            ->selectRaw('ds.created_at as reported_at')
            ->selectRaw('ds.created_at as created_at')
            ->selectRaw('false as suspicious')
            ->whereNull('ds.resolved_at')
            ->whereNull('p.deleted_at');

        $reviews = DB::table('reviews as r')
            ->leftJoin('properties as rp', function ($join) {
                $join->on('r.reviewable_id', '=', 'rp.id')
                    ->where('r.reviewable_type', Property::class);
            })
            ->leftJoin('agencies as ra', function ($join) {
                $join->on('r.reviewable_id', '=', 'ra.id')
                    ->where('r.reviewable_type', Agency::class);
            })
            ->selectRaw("'review' as source_type")
            ->selectRaw('r.id as source_id')
            ->selectRaw("'review' as type")
            ->selectRaw("CASE r.status WHEN 'reported' THEN 'flagged' WHEN 'rejected' THEN 'hidden' ELSE 'pending' END as status")
            ->selectRaw("'review' as subject_type")
            ->selectRaw('r.id as subject_id')
            ->selectRaw('COALESCE(rp.agency_id, ra.id) as agency_id')
            ->selectRaw('r.author_id as reporter_id')
            ->selectRaw("COALESCE(r.title, CASE WHEN r.status = 'reported' THEN 'reported' ELSE 'pending' END) as reason")
            ->selectRaw("CASE r.status WHEN 'reported' THEN 'reported' WHEN 'rejected' THEN 'hidden' ELSE 'pending' END as reason_code")
            ->selectRaw('NULL::text as details')
            ->selectRaw('COALESCE(r.updated_at, r.created_at) as reported_at')
            ->selectRaw('r.created_at as created_at')
            ->selectRaw('('.self::SUSPICIOUS_REVIEW_SQL.') as suspicious')
            ->whereIn('r.status', $hiddenReviews
                ? [ReviewStatus::Rejected->value]
                : [ReviewStatus::Pending->value, ReviewStatus::Reported->value])
            ->whereNull('r.deleted_at')
            // P223.03 (TCK-2173) — l'avis d'un bien supprimé quitte la file, comme les trois branches
            // de biens ; l'avis d'une agence n'a pas de bien joint (`rp` nul) et reste.
            ->whereNull('rp.deleted_at');

        return $properties->unionAll($propertyReports)->unionAll($duplicates)->unionAll($reviews);
    }

    /**
     * @param  Collection<int,object>  $rows
     * @return Collection<int,array<string,mixed>>
     */
    private function hydrateItems(Collection $rows): Collection
    {
        $propertyIds = $rows
            ->where('subject_type', 'property')
            ->pluck('subject_id')
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values();
        $reviewIds = $rows
            ->where('source_type', 'review')
            ->pluck('source_id')
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values();
        $userIds = $rows
            ->pluck('reporter_id')
            ->filter()
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values();
        $agencyIds = $rows
            ->pluck('agency_id')
            ->filter()
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values();

        $properties = Property::query()->with('agency')->whereIn('id', $propertyIds)->get()->keyBy('id');
        $reviews = Review::query()->with(['author', 'reviewable'])->whereIn('id', $reviewIds)->get()->keyBy('id');
        $users = User::query()->whereIn('id', $userIds)->get()->keyBy('id');
        $agencies = Agency::query()->whereIn('id', $agencyIds)->get()->keyBy('id');
        $claims = ModerationClaim::query()
            ->with('claimedBy')
            ->whereIn('item_key', $rows->map(fn (object $row) => "{$row->source_type}:{$row->source_id}"))
            ->where('expires_at', '>', now())
            ->get()
            ->keyBy('item_key');
        $duplicates = DuplicateSuspicion::query()
            ->with('matchedProperty.agency')
            ->whereIn('id', $rows->where('source_type', 'suspected_duplicate')->pluck('source_id'))
            ->get()
            ->keyBy('id');

        return $rows->map(function (object $row) use ($properties, $reviews, $users, $agencies, $claims, $duplicates): array {
            $sourceType = (string) $row->source_type;
            $sourceId = (int) $row->source_id;
            $subjectId = (int) $row->subject_id;
            $subject = null;
            $reportedCount = null;

            if ((string) $row->subject_type === 'property') {
                $property = $properties->get($subjectId);
                $subject = $property ? [
                    'id' => $property->id,
                    'title' => $property->title,
                    'subtitle' => $property->reference_number,
                    'href' => '/super-admin/properties?filter%5Bsearch%5D='.urlencode((string) $property->reference_number),
                ] : null;
            } elseif ($sourceType === 'review') {
                $review = $reviews->get($sourceId);
                $reviewable = $review?->reviewable;
                $subject = $review ? [
                    'id' => $review->id,
                    'title' => $review->title ?: 'Avis sans titre',
                    'subtitle' => $reviewable?->title ?? $reviewable?->name ?? null,
                    'href' => '/super-admin/moderation?filter%5Btype%5D=review',
                ] : null;
                $reportedCount = (int) ($review?->reported_count ?? 0);
            }

            $reporter = $users->get((int) ($row->reporter_id ?? 0));
            $agency = $agencies->get((int) ($row->agency_id ?? 0));
            $claim = $claims->get("{$sourceType}:{$sourceId}");
            $duplicate = $sourceType === 'suspected_duplicate' ? $duplicates->get($sourceId) : null;

            return [
                'id' => "{$sourceType}:{$sourceId}",
                'source_type' => $sourceType,
                'source_id' => $sourceId,
                'type' => (string) $row->type,
                'status' => (string) $row->status,
                'subject_type' => (string) $row->subject_type,
                'subject_id' => $subjectId,
                'subject' => $subject,
                'reporter' => $reporter ? [
                    'id' => $reporter->id,
                    // P193.05 (TCK-2053) — un compte créé par téléphone n'a ni nom ni e-mail.
                    'name' => $reporter->full_name ?: ($reporter->email ?: $reporter->phone),
                    'email' => $reporter->email,
                ] : null,
                'agency' => $agency ? [
                    'id' => $agency->id,
                    'name' => $agency->name,
                    'slug' => $agency->slug,
                ] : null,
                'reason' => $this->reasonFor($sourceType, $sourceId, (string) ($row->reason ?? ''), $reviews),
                'reported_count' => $reportedCount,
                // TCK-597 (ADR-0054 §6) — drapeau de tri, jamais une décision.
                'suspicious' => (bool) $row->suspicious,
                // TCK-597 (ADR-0054 §5) — le signal, et l'annonce que le sujet recopierait.
                'duplicate' => $duplicate ? [
                    'signal' => $duplicate->signal,
                    'distance' => $duplicate->distance,
                    'matched' => $duplicate->matchedProperty ? [
                        'id' => $duplicate->matchedProperty->id,
                        'title' => $duplicate->matchedProperty->title,
                        'subtitle' => $duplicate->matchedProperty->reference_number,
                        'agency' => $duplicate->matchedProperty->agency?->name,
                    ] : null,
                ] : null,
                // TCK-597 (ADR-0043 §7) — qui tient l'élément, et jusqu'à quand.
                'claim' => $claim ? [
                    'by' => [
                        'id' => $claim->claimed_by_id,
                        'name' => $claim->claimedBy?->full_name ?: $claim->claimedBy?->email,
                    ],
                    'claimed_at' => $claim->claimed_at,
                    'expires_at' => $claim->expires_at,
                ] : null,
                'reported_at' => $row->reported_at,
                'created_at' => $row->created_at,
            ];
        });
    }

    /**
     * @param  Collection<int,Review>  $reviews
     */
    private function reasonFor(string $sourceType, int $sourceId, string $fallback, Collection $reviews): string
    {
        if ($sourceType !== 'review') {
            return $fallback;
        }

        $review = $reviews->get($sourceId);
        $reports = collect($review?->metadata['reports'] ?? []);
        $last = $reports->last();

        return (string) (($last['reason'] ?? null) ?: $fallback);
    }

    /**
     * @return array{0:string,1:int}
     */
    private function parseQueueId(string $queueId): array
    {
        if (! str_contains($queueId, ':')) {
            throw ValidationException::withMessages(['id' => __('errors.moderation.item_id_invalid')]);
        }

        [$sourceType, $rawId] = explode(':', $queueId, 2);
        if (! array_key_exists($sourceType, self::DECISIONS) || ! ctype_digit($rawId)) {
            throw ValidationException::withMessages(['id' => __('errors.moderation.item_id_invalid')]);
        }

        return [$sourceType, (int) $rawId];
    }

    private function decideProperty(Property $property, User $actor, string $decision, ?string $reason): Property
    {
        if ($decision === 'approve') {
            return $this->propertyModeration->approve($property, $actor);
        }

        return $this->propertyModeration->reject($property, $actor, (string) $reason);
    }

    private function decidePropertyReport(PropertyReport $report, User $actor, string $decision, ?string $reason, ?string $reasonCode): Property
    {
        $this->propertyModeration->resolveReport($report, $actor, $decision, $reason, $reasonCode);

        return Property::withTrashed()->findOrFail($report->property_id);
    }

    private function decideReview(Review $review, User $actor, string $decision, ?string $reason, ?string $reasonCode): Review
    {
        // `remove` est le mot de la file ; le service des avis l'appelle `delete`.
        $result = $this->reviewModeration->moderate($review, $actor, $decision === 'remove' ? 'delete' : $decision, $reason, $reasonCode);

        return $result['review'];
    }
}
