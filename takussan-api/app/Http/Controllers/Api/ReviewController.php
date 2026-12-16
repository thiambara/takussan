<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\IndexReceivedReviewsRequest;
use App\Http\Requests\Api\ModerateReviewBatchRequest;
use App\Http\Requests\Api\ModerateReviewRequest;
use App\Http\Requests\Api\ReplyReviewRequest;
use App\Http\Requests\Api\ReportReviewRequest;
use App\Http\Requests\Api\StoreForAgencyReviewRequest;
use App\Http\Requests\Api\StoreForAgentReviewRequest;
use App\Http\Requests\Api\StoreForPropertyReviewRequest;
use App\Http\Requests\Api\StoreForServiceProviderReviewRequest;
use App\Http\Resources\ReviewResource;
use App\Models\Agency;
use App\Models\Enums\ReviewStatus;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\Review;
use App\Models\User;
use App\Services\Property\PrimaryPropertyContact;
use App\Services\Review\ReceivedReviews;
use App\Services\Review\ReviewEligibility;
use App\Services\Review\ReviewModerationScope;
use App\Services\Review\ReviewModerationService;
use App\Services\Review\ReviewNotifier;
use App\Services\Review\ReviewReportService;
use App\Services\Review\ReviewRiskClassifier;
use App\Support\CaseInsensitive;
use App\Support\Http\ParametreUnique;
use App\Support\VisitorFingerprint;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class ReviewController extends Controller
{
    public function __construct(
        private readonly ReviewModerationService $moderationService,
        private readonly ReviewModerationScope $scope,
        private readonly ReviewNotifier $notifier,
    ) {}

    /** TCK-597 — plafond de `per_page` de la file et des listes d'un sujet : un client ne tire pas toute la table. */
    public const MAX_PER_PAGE = 100;

    /**
     * La file de modération des avis, et la liste « mes avis » de l'auteur.
     *
     * Supports `filter[moderation_status]=pending|flagged|approved|rejected`, `filter[reported]=1`,
     * `filter[subject_type]=…`, `filter[author_id]=me`, sort by `-reported_count`, `-created_at`.
     *
     * TCK-597 (ADR-0043 §1) — la file est CLOISONNÉE : le super-admin voit tout, l'admin d'agence
     * les seuls avis dont `reviews.agency_id` est l'agence de son profil actif, et `pending_count`
     * compte le même périmètre. `filter[author_id]=me` reste ouvert à tout auteur, sur ses seuls avis.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $authorFilter = $request->query('filter.author_id')
            ?? data_get($request->query('filter', []), 'author_id');

        $isSelfFilter = in_array($authorFilter, ['me', 'auth', (string) $user->id], true);
        if (! $isSelfFilter) {
            $this->authorize('viewModerationQueue', Review::class);
        }

        // verif-597 passe 2 n2 — l'avatar de l'auteur et le profil plateforme de l'acteur
        // (`Gate::before`, deux fois par ligne pour `can_reply` / `can_moderate`) chargés une fois.
        $user->loadMissing('platformProfile');
        $query = Review::query()->with(['author.media', 'reviewable' => self::reviewableWithAccount(...)]);

        if ($isSelfFilter) {
            $query->where('author_id', $user->id);
        } else {
            $this->scope->restrict($query, $user);
            if ($authorFilter !== null && $authorFilter !== '') {
                $query->where('author_id', (int) $authorFilter);
            }
        }

        // TCK-2930 — `filter[search]` : le titre et la référence du bien, le nom de l'auteur, le nom
        // de l'agent noté. Posé APRÈS le cloisonnement et dans un seul groupe : les OU ne sortent
        // jamais du périmètre. Avant les comptes de risque, qui portent ainsi sur la liste cherchée.
        if (! $isSelfFilter) {
            self::search($query, $request->query('filter.search') ?? data_get($request->query('filter', []), 'search'));
        }

        $status = $request->query('filter.moderation_status')
            ?? data_get($request->query('filter', []), 'moderation_status');
        if ($status) {
            // Map the UI statuses to internal ReviewStatus values.
            $statusMap = [
                'pending' => ReviewStatus::Pending,
                'flagged' => ReviewStatus::Reported,
                'reported' => ReviewStatus::Reported,
                'approved' => ReviewStatus::Approved,
                'rejected' => ReviewStatus::Rejected,
            ];
            // TCK-1407 (P151.06) — une liste (`filter[moderation_status][]=`) est ignorée, comme un statut inconnu.
            $status = ParametreUnique::valeur($status);
            if ($status !== null && isset($statusMap[$status])) {
                $query->where('status', $statusMap[$status]->value);
            }
        }

        // TCK-2722 — sous `filter[author_id]=me`, l'auteur ne lit pas le nombre de signalements
        // (la ressource le lui retire) : ni filtre, ni tri par signalements.
        // Reprise (décision de la session) — la file d'agence liste aussi des avis qu'elle ne modère
        // pas (sur l'agence elle-même, par exemple) : la ressource leur retire `reported_count` et
        // `risk`, donc le filtre, le tri et les comptes par signalement ou par risque ne portent que
        // sur les types qu'elle modère — sans quoi l'ordre ou le filtre trahirait le compte tu. La
        // liste elle-même est inchangée. Le super-admin modère tout : aucune borne.
        $moderatedTypes = $isSelfFilter || $user->agitEnConsole() ? null : Review::AGENCY_MODERATED_TYPES;
        $reported = $request->query('filter.reported')
            ?? data_get($request->query('filter', []), 'reported');
        if (! $isSelfFilter && in_array($reported, [1, '1', true, 'true'], true)) {
            $query->where('reported_count', '>', 0);
            if ($moderatedTypes !== null) {
                $query->whereIn('reviews.reviewable_type', $moderatedTypes);
            }
        }

        $subjectType = $request->query('filter.subject_type')
            ?? data_get($request->query('filter', []), 'subject_type');
        if ($subjectType) {
            $query->where('reviewable_type', $subjectType);
        }

        // TCK-2672 — le risque ({@see ReviewRiskClassifier}) : les deux comptes portent sur la
        // file telle qu'elle est filtrée, AVANT le filtre de risque — les pastilles « À risque » et
        // « Sans risque » se lisent ensemble, quel que soit l'onglet ouvert.
        // Vérification adverse — hors de la file de modération (`filter[author_id]=me`), l'auteur ne
        // lit pas le risque (la ressource le lui retire) : ni compteur, ni filtre, ni tri par risque.
        $riskCounts = $isSelfFilter ? null : ReviewRiskClassifier::counts($query, $moderatedTypes);
        $risk = $isSelfFilter ? null : ParametreUnique::valeur($request->query('filter.risk') ?? data_get($request->query('filter', []), 'risk'));
        if (in_array($risk, ReviewRiskClassifier::LEVELS, true)) {
            ReviewRiskClassifier::whereLevel($query, $risk, $moderatedTypes);
        }

        // Sorting — default surfaces the queue (most reported first, then fresh).
        // P216.04 (TCK-2126) — `sort[]=…` vaut l'ordre par défaut (TCK-1407), et n'est plus casté.
        $sort = ParametreUnique::chaine($request, 'sort') ?? '-reported_count,-created_at';
        foreach (explode(',', $sort) as $spec) {
            $spec = trim($spec);
            if ($spec === '') {
                continue;
            }
            $direction = 'asc';
            if (str_starts_with($spec, '-')) {
                $direction = 'desc';
                $spec = substr($spec, 1);
            }
            if (in_array($spec, ['created_at', 'rating', 'id'], true)) {
                $query->orderBy($spec, $direction);
            } elseif ($spec === 'reported_count' && ! $isSelfFilter) {
                // TCK-2722 — tri ignoré pour l'auteur, y compris celui par défaut : il retombe sur la date.
                if ($moderatedTypes === null) {
                    $query->orderBy($spec, $direction);
                } else {
                    // Reprise — un avis que l'agence ne modère pas se range comme sans signalement.
                    $in = implode(', ', array_fill(0, count($moderatedTypes), '?'));
                    $query->orderByRaw("CASE WHEN reviews.reviewable_type IN ({$in}) THEN reviews.reported_count ELSE 0 END {$direction}", $moderatedTypes);
                }
            } elseif ($spec === 'risk' && ! $isSelfFilter) {
                // TCK-2672 — `risk` : à risque d'abord ; `-risk` : sans risque d'abord.
                ReviewRiskClassifier::orderBy($query, $direction, $moderatedTypes);
            } elseif ($spec === 'pending_first') {
                // TCK-597 — la vue d'agence montre les avis à trancher d'abord : en attente, puis
                // signalés, puis le reste. Trié par le serveur, sur toute la file, pas par page.
                $query->orderByRaw("CASE status WHEN 'pending' THEN 0 WHEN 'reported' THEN 1 ELSE 2 END");
            }
        }

        // Reprise de TCK-2722 — un tri dont toutes les clés sont ignorées (l'auteur et
        // `sort=-reported_count`, `sort=risk`) ne posait AUCUN ordre : la page sortait dans l'ordre
        // physique de la table. Sans ordre posé, la date, la plus récente d'abord ; et toujours un
        // départage par identifiant, pour que les ex aequo (`pending_first`, `-reported_count`)
        // ne dépendent pas du tas et que la pagination reste stable.
        if (($query->getQuery()->orders ?? []) === []) {
            $query->orderBy('reviews.created_at', 'desc');
        }
        $query->orderBy('reviews.id', 'desc');

        $perPage = max(1, min((int) $request->input('per_page', 20), self::MAX_PER_PAGE));
        $paginator = $query->paginate($perPage);

        // Meta — le compteur de la file, dans le MÊME périmètre que la liste.
        $pendingCount = $isSelfFilter
            ? Review::query()->where('author_id', $user->id)
                ->whereIn('status', [ReviewStatus::Pending->value, ReviewStatus::Reported->value])
                ->count()
            : $this->scope->pendingCount($user);

        return $this->json([
            'data' => ReviewResource::collection($paginator)->toArray($request),
            'meta' => $this->paginationMeta($paginator, ['pending_count' => $pendingCount, 'risk_counts' => $riskCounts]),
        ]);
    }

    /**
     * TCK-2930 — la recherche de la file, insensible à la casse ({@see CaseInsensitive}, ADR-0025 :
     * « SACRÉ » trouve « Sacré-Cœur », mais « sacre » ne le trouve pas, faute de repli d'accents).
     * Chaque mot doit se trouver dans le prénom ou le nom d'une même personne (« Fatou Ndiaye ») ;
     * la saisie entière, dans le titre ou la référence du bien.
     *
     * @param  Builder<Review>  $query
     */
    private static function search(Builder $query, mixed $value): void
    {
        $value = trim(ParametreUnique::valeur($value) ?? '');
        if ($value === '') {
            return;
        }

        $motif = '%'.addcslashes(CaseInsensitive::fold($value), '\\%_').'%';
        $mots = array_map(
            fn (string $mot) => '%'.addcslashes(CaseInsensitive::fold($mot), '\\%_').'%',
            preg_split('/\s+/u', $value, -1, PREG_SPLIT_NO_EMPTY) ?: [],
        );
        $personne = function (Builder $u) use ($mots): void {
            foreach ($mots as $mot) {
                $u->where(fn (Builder $l) => $l
                    ->whereRaw(CaseInsensitive::sql('users.first_name').' like ?', [$mot])
                    ->orWhereRaw(CaseInsensitive::sql('users.last_name').' like ?', [$mot])
                    ->orWhereRaw(CaseInsensitive::sql('users.username').' like ?', [$mot]));
            }
        };

        $query->where(function (Builder $w) use ($motif, $personne): void {
            $w->whereHasMorph('reviewable', [Property::class], fn (Builder $p) => $p
                ->whereRaw(CaseInsensitive::sql('properties.title').' like ?', [$motif])
                ->orWhereRaw(CaseInsensitive::sql('properties.reference_number').' like ?', [$motif]))
                ->orWhereHasMorph('reviewable', [User::class], $personne)
                ->orWhereHas('author', $personne);
        });
    }

    /**
     * Unified moderation endpoint — admin queue uses this rather than the
     * split approve/reject/hide legacy routes. Body: `{ decision, reason? }`.
     */
    public function moderate(ModerateReviewRequest $request, Review $review): JsonResponse
    {
        $data = $request->validated();

        $result = $this->moderationService->moderate(
            $review,
            $request->user(),
            $data['decision'],
            $data['reason'] ?? null,
            $data['reason_code'] ?? null,
        );

        if ($result['deleted']) {
            return $this->json([
                'data' => ['id' => $review->id, 'deleted' => true],
            ]);
        }

        return $this->json([
            'data' => ReviewResource::make($result['review'])->resolve($request),
        ]);
    }

    /**
     * TCK-2672 — `POST /api/reviews/moderate-batch` : publier un lot d'avis sans risque, tout ou
     * rien ({@see ReviewModerationService::approveBatch()}).
     */
    public function moderateBatch(ModerateReviewBatchRequest $request): JsonResponse
    {
        $ids = $this->moderationService->approveBatch($request->validated('review_ids'), $request->user());

        return $this->json(['data' => ['decision' => 'approve', 'review_ids' => $ids, 'count' => count($ids)]]);
    }

    /**
     * List the reports filed against a review — used by the admin detail
     * panel. Joins reporter user data when possible.
     *
     * TCK-597 — l'empreinte d'un signalant anonyme n'est jamais rendue : il est « anonyme ».
     */
    public function reports(Request $request, Review $review): JsonResponse
    {
        $this->authorize('viewReports', $review);

        $reports = collect($review->metadata['reports'] ?? [])
            ->map(function (array $r): array {
                $userId = isset($r['user_id']) ? (int) $r['user_id'] : null;
                $user = $userId ? User::find($userId) : null;

                return [
                    'user_id' => $userId,
                    'anonymous' => $userId === null,
                    'user' => $user ? [
                        'id' => $user->id,
                        // P193.05 (TCK-2053) — un compte créé par téléphone n'a ni nom ni e-mail.
                        'name' => $user->full_name ?: ($user->email ?: $user->phone),
                        'email' => $user->email,
                    ] : null,
                    'reason' => $r['reason'] ?? null,
                    // TCK-1504 — stocké en `toISOString()` dans `metadata` : rendu à la forme d'ADR-0018.
                    'reported_at' => isset($r['reported_at']) ? $this->instant(Carbon::parse($r['reported_at'])) : null,
                ];
            })
            ->values()
            ->all();

        return $this->json([
            'data' => $reports,
            'meta' => ['total' => count($reports)],
        ]);
    }

    public function indexForProperty(Request $request, Property $property): JsonResponse
    {
        return $this->subjectReviews($request, $property->reviews(), $property);
    }

    /**
     * verif-597 passe 4, n4 — la page des avis publiés d'un sujet (bien, agence). Les drapeaux
     * `can_reply` / `can_moderate` relisaient, ligne à ligne, le profil plateforme de l'acteur
     * (`Gate::before`) et la cible (`ReviewPolicy::reply`) : l'acteur est chargé une fois, la cible
     * est le sujet lui-même, posé sur chaque avis. La page est plafonnée comme la file.
     */
    private function subjectReviews(Request $request, MorphMany $reviews, Model $subject): JsonResponse
    {
        $request->user()?->loadMissing('platformProfile');

        $page = $reviews->with('author.media')
            ->where('is_approved', true)
            ->latest()
            ->paginate(max(1, min((int) $request->input('per_page', 10), self::MAX_PER_PAGE)));
        $page->getCollection()->each->setRelation('reviewable', $subject);

        return $this->json([
            'data' => ReviewResource::collection($page)->toArray($request),
            'meta' => $this->paginationMeta($page),
        ]);
    }

    /**
     * TCK-597 (AC7) — `GET /api/reviews/received` : la boîte des avis reçus de l'acteur (agent,
     * bailleur publieur, prestataire, admin d'agence), filtrée côté serveur, une seule requête.
     */
    public function received(IndexReceivedReviewsRequest $request, ReceivedReviews $received): JsonResponse
    {
        $filters = $request->validated('filter', []);
        // verif-597 passe 2 n2 — `Gate::before` relit le profil plateforme de l'acteur deux fois
        // par ligne (`can_reply`, `can_moderate`) : chargé une fois.
        $request->user()->loadMissing('platformProfile');

        $query = $received->for($request->user())
            ->with(['author.media', 'reviewable' => self::reviewableWithAccount(...)])
            ->latest('reviews.created_at')
            ->latest('reviews.id');

        // TCK-2863 — les filtres du sujet et de la réponse valent aussi pour `meta.distribution` et
        // `meta.pending_count` ; le filtre de STATUT non : il choisit un onglet, et la répartition
        // (avis publiés) comme le compte en attente décrivent toute la boîte.
        $filtrer = function (Builder $q) use ($filters): Builder {
            if (isset($filters['property_id'])) {
                $q->where('reviews.reviewable_type', Property::class)
                    ->where('reviews.reviewable_id', (int) $filters['property_id']);
            }
            if (isset($filters['replied'])) {
                $replied = filter_var($filters['replied'], FILTER_VALIDATE_BOOLEAN);
                $replied ? $q->whereNotNull('reviews.reply_content') : $q->whereNull('reviews.reply_content');
            }
            if (isset($filters['subject_type'])) {
                $q->where('reviews.reviewable_type', IndexReceivedReviewsRequest::SUBJECT_TYPES[$filters['subject_type']]);
            }

            return $q;
        };
        $filtrer($query);
        if (isset($filters['status'])) {
            $query->where('reviews.status', $filters['status']);
        }

        $paginator = $query->paginate((int) $request->validated('per_page', 20));

        return $this->json([
            'data' => ReviewResource::collection($paginator->getCollection())->toArray($request),
            'meta' => [
                ...$this->paginationMeta($paginator),
                ...$this->receivedMeta($request->user(), $received, $filtrer),
            ],
        ]);
    }

    /**
     * TCK-2863 — la répartition 5→1 des avis PUBLIÉS (`is_approved`, comme la note de la fiche
     * publique) de la boîte, et le nombre d'avis reçus qui attendent leur validation : sur tout
     * l'ensemble filtré, indépendamment de la page.
     *
     * @param  Closure(Builder): Builder  $filtrer
     * @return array{distribution: array<int, int>, pending_count: int}
     */
    private function receivedMeta(User $user, ReceivedReviews $received, Closure $filtrer): array
    {
        $parNote = $filtrer($received->for($user))
            ->where('reviews.is_approved', true)
            ->toBase()
            ->select('reviews.rating', DB::raw('count(*) as total'))
            ->groupBy('reviews.rating')
            ->pluck('total', 'rating');

        $distribution = [];
        foreach ([5, 4, 3, 2, 1] as $note) {
            $distribution[$note] = (int) ($parNote[$note] ?? 0);
        }

        return [
            'distribution' => $distribution,
            'pending_count' => $filtrer($received->pendingFor($user))->count(),
        ];
    }

    /**
     * verif-597 passe 3, n3 — `ReviewResource` titre un avis de prestataire par le nom de son
     * compte : sans ce préchargement, chaque ligne relisait `users`.
     */
    private static function reviewableWithAccount(MorphTo $reviewable): void
    {
        // TCK-2672 — la photo principale et l'agent principal d'un bien noté, chargés une fois.
        $reviewable->morphWith([
            ServiceProviderProfile::class => ['user'],
            Property::class => ['media', ...PrimaryPropertyContact::eagerLoads()],
        ]);
    }

    public function storeForProperty(StoreForPropertyReviewRequest $request, Property $property): JsonResponse
    {
        $user = $request->user();

        // TCK-305 — l'éligibilité (réservation honorée ou bail) court dans
        // StoreForPropertyReviewRequest::authorize(), donc AVANT la validation : un appel non
        // éligible ET mal formé doit rendre 403, pas 422. Le 422 ci-dessous reste ici — « déjà
        // noté » n'est pas un refus d'accès mais un état métier.
        $data = $request->validated();

        // verif-597 M4 — le contrôle et l'écriture sous le verrou de la ligne PARENT : l'index
        // `reviews_author_subject_context_uniq` ne couvre pas cette voie (pas de `context_id`), et quatre
        // envois simultanés posaient quatre avis.
        $review = DB::transaction(function () use ($property, $user, $data, $request) {
            Property::query()->whereKey($property->getKey())->lockForUpdate()->first();

            // verif-597 M2 — un avis RETIRÉ par la plateforme compte : il interdit d'en redéposer un.
            $alreadyReviewed = $property->reviews()->withTrashed()->where('author_id', $user->id)->exists();
            abort_code_if($alreadyReviewed, 422, 'review.property_already_reviewed');

            return $property->reviews()->create(array_merge($data, [
                'author_id' => $user->id,
                'is_approved' => false,
                'status' => ReviewStatus::Pending,
                'metadata' => $this->creationMetadata($request),
            ]));
        });
        $this->notifier->toModerate($review);

        return $this->json(['data' => ReviewResource::make($review)->resolve($request)], 201);
    }

    /**
     * TCK-078 — delete the reply authored by the property/agency owner
     * (or an admin) on a review. Keeps the review itself intact; only the
     * `reply_content` block is wiped so the public view reverts to a
     * "no reply yet" state.
     */
    public function deleteReply(Request $request, Review $review): JsonResponse
    {
        // TCK-597 — `ReviewPolicy::deleteReply` : la clause `agency_id === $user->agency_id`
        // ouvrait le geste au bailleur de l'agence.
        $this->authorize('deleteReply', $review);

        abort_code_if($review->reply_content === null, 404, 'review.no_reply');

        $review->update([
            'reply_content' => null,
            'replied_by_id' => null,
            'replied_at' => null,
        ]);

        return $this->json(['data' => ReviewResource::make($review->refresh())->resolve($request)]);
    }

    public function reply(ReplyReviewRequest $request, Review $review): JsonResponse
    {
        $user = $request->user();

        // Rejected is a terminal state: no public-facing view, no reply.
        // Reply is not a ReviewStatus transition so assertTransition() does
        // not fit — just guard directly on the terminal state.
        abort_code_if(
            ($review->status ?? ReviewStatus::Pending) === ReviewStatus::Rejected,
            422,
            'review.reply_rejected'
        );

        $data = $request->validated();

        $review->update([
            'reply_content' => $data['reply_content'],
            'replied_by_id' => $user->id,
            'replied_at' => now(),
        ]);

        return $this->json(['data' => ReviewResource::make($review->refresh())->resolve($request)]);
    }

    public function approve(Request $request, Review $review): JsonResponse
    {
        $this->authorize('moderate', $review);

        $review = $this->moderationService->approve($review, $request->user());

        return $this->json(['data' => ReviewResource::make($review)->resolve($request)]);
    }

    public function reject(Request $request, Review $review): JsonResponse
    {
        $this->authorize('moderate', $review);

        $review = $this->moderationService->reject($review, $request->user());

        return $this->json(['data' => ReviewResource::make($review)->resolve($request)]);
    }

    public function indexForAgency(Request $request, Agency $agency): JsonResponse
    {
        return $this->subjectReviews($request, $agency->reviews(), $agency);
    }

    public function storeForAgency(StoreForAgencyReviewRequest $request, Agency $agency): JsonResponse
    {
        $user = $request->user();

        // TCK-305 — même raison que dans storeForProperty() ci-dessus.
        $data = $request->validated();
        // TCK-2577 — le bail trouvé par `forAgency()`, ou null (super-admin sans bail).
        $proof = $request->proof();

        // verif-597 M4 — même verrou parent que storeForProperty().
        $review = DB::transaction(function () use ($agency, $user, $data, $proof, $request) {
            Agency::query()->whereKey($agency->getKey())->lockForUpdate()->first();

            $alreadyReviewed = $agency->reviews()->withTrashed()->where('author_id', $user->id)->exists();
            abort_code_if($alreadyReviewed, 422, 'review.agency_already_reviewed');

            return $agency->reviews()->create(array_merge($data, [
                'author_id' => $user->id,
                'context_type' => $proof?->getMorphClass(),
                'context_id' => $proof?->getKey(),
                'is_approved' => false,
                'status' => ReviewStatus::Pending,
                'metadata' => $this->creationMetadata($request),
            ]));
        });
        $this->notifier->toModerate($review);

        return $this->json(['data' => ReviewResource::make($review)->resolve($request)], 201);
    }

    /**
     * TCK-597 (ADR-0043 §3, AC8) — `POST /api/agents/{user}/reviews`. Une fois par auteur et par
     * agent : la ligne de l'agent est verrouillée le temps du contrôle, deux envois simultanés ne
     * passent pas tous les deux. L'avis porte sa preuve (`context_*`) et l'agence du bien de cette
     * preuve, qui le modère.
     */
    public function storeForAgent(StoreForAgentReviewRequest $request, User $user): JsonResponse
    {
        $author = $request->user();
        $proof = $request->proof();
        $data = $request->validated();

        $review = DB::transaction(function () use ($author, $user, $proof, $data, $request) {
            User::query()->whereKey($user->id)->lockForUpdate()->first();

            abort_code_if(
                // verif-597 M2 — un avis retiré compte (ADR-0043 §3) : sinon l'index le refusait en 500.
                $user->receivedReviews()->withTrashed()->where('author_id', $author->id)->exists(),
                422,
                'review.agent_already_reviewed'
            );

            return $user->receivedReviews()->create(array_merge($data, [
                'author_id' => $author->id,
                'agency_id' => $this->proofAgency($proof),
                'context_type' => $proof->getMorphClass(),
                'context_id' => $proof->getKey(),
                'is_approved' => false,
                'status' => ReviewStatus::Pending,
                'metadata' => $this->creationMetadata($request),
            ]));
        });
        $this->notifier->toModerate($review);

        return $this->json(['data' => ReviewResource::make($review)->resolve($request)], 201);
    }

    /**
     * TCK-597 (ADR-0043 §3, AC9) — `POST /api/service-providers/{serviceProviderProfile}/reviews`.
     * Une fois par auteur et par INTERVENTION (l'index `reviews_author_subject_context_uniq` le garde en
     * base). Modéré par la plateforme seule.
     */
    public function storeForServiceProvider(StoreForServiceProviderReviewRequest $request, ServiceProviderProfile $serviceProviderProfile): JsonResponse
    {
        $author = $request->user();
        $intervention = $request->intervention();
        $data = $request->safe()->except('maintenance_request_id');

        $review = DB::transaction(function () use ($author, $serviceProviderProfile, $intervention, $data, $request) {
            MaintenanceRequest::query()->whereKey($intervention->id)->lockForUpdate()->first();

            abort_code_if(
                $serviceProviderProfile->reviews()->withTrashed()
                    ->where('author_id', $author->id)
                    ->where('context_type', $intervention->getMorphClass())
                    ->where('context_id', $intervention->id)
                    ->exists(),
                422,
                'review.intervention_already_reviewed'
            );

            return $serviceProviderProfile->reviews()->create(array_merge($data, [
                'author_id' => $author->id,
                'agency_id' => $this->proofAgency($intervention),
                'context_type' => $intervention->getMorphClass(),
                'context_id' => $intervention->id,
                'is_approved' => false,
                'status' => ReviewStatus::Pending,
                'metadata' => $this->creationMetadata($request),
            ]));
        });

        return $this->json(['data' => ReviewResource::make($review)->resolve($request)], 201);
    }

    /** TCK-597 — `GET /api/me/review-opportunities` : ce que l'acteur peut noter, avec la preuve. */
    public function opportunities(Request $request, ReviewEligibility $eligibility): JsonResponse
    {
        return $this->json([
            'data' => $eligibility->opportunities($request->user()),
            // TCK-2863 — à part de `data`, dont chaque ligne garde sa forme `{type, subject, context}` :
            // les baux clôturés récemment, à noter ; `target` est l'opportunité à poster telle quelle.
            'lease_closed' => $eligibility->closedLeaseOpportunities($request->user()),
        ]);
    }

    /** L'agence du bien de la preuve : celle qui modère l'avis (ADR-0043 §1). */
    private function proofAgency(Model $proof): ?int
    {
        $propertyId = $proof->getAttribute('property_id');
        $agencyId = $propertyId === null ? null : Property::withTrashed()->whereKey($propertyId)->value('agency_id');

        return $agencyId === null ? null : (int) $agencyId;
    }

    public function report(ReportReviewRequest $request, Review $review, ReviewReportService $reports): JsonResponse
    {
        // TCK-597 — la règle (dédoublonnage, seuil) vit dans `ReviewReportService`, partagée avec
        // la route publique sans compte.
        $reports->report($review, $request->user(), VisitorFingerprint::of($request), $request->validated('reason'));

        return $this->json(['message' => __('messages.review_reported')]);
    }

    /**
     * TCK-597 (ADR-0043 §6) — l'empreinte de l'adresse d'où l'avis est déposé, jamais l'IP en
     * clair : elle sert à repérer des avis d'auteurs différents venus de la même adresse.
     *
     * @return array<string, mixed>
     */
    private function creationMetadata(Request $request): array
    {
        return ['ip_hash' => VisitorFingerprint::of($request)];
    }
}
