<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Filters\DateBoundaryFilter;
use App\Http\Filters\ExactIdentifierFilter;
use App\Http\Requests\Api\IndexAuditLogRequest;
use App\Models\Activity;
use App\Models\User;
use App\Services\Audit\AuditScope;
use App\Services\Audit\LectureDeLAgence;
use App\Support\AgencyKindGuard;
use App\Support\CaseInsensitive;
use App\Support\Http\ParametreUnique;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\QueryBuilder;

class AuditLogController extends Controller
{
    public function indexByEntity(Request $request, string $entity, int $id): JsonResponse
    {
        $user = $request->user();
        // TCK-2260 (P116.07) — `ActivityLogPolicy::viewAny` : l'admin ET `reports.view_agency`.
        abort_unless($user->can('viewAny', Activity::class), 403);
        AgencyKindGuard::ensureStandardForNonGlobal(
            $user,
            $request->activeProfile()?->agency_id ?? $user->agency_id,
        );

        // TCK-601 (AD9) — le type est résolu en CLASSE EXACTE. L'ancien `subject_type LIKE
        // '%<Entity>'` attrapait aussi `PlatformPayout` pour `payout`, et aucun filtre d'agence ne
        // bornait la lecture : l'historique d'un objet de n'importe quelle agence se lisait en
        // changeant l'identifiant. `Str::studly` traite les slugs composés (`booking_payment`).
        $class = 'App\\Models\\'.Str::studly($entity);
        abort_unless(
            preg_match('/^[a-z][a-z0-9_-]*$/i', $entity) === 1
            && class_exists($class) && is_subclass_of($class, Model::class)
            && ! (new \ReflectionClass($class))->isAbstract(),
            404,
        );

        $query = AuditScope::apply(
            Activity::query()->with('causer'),
            $user,
            $request->activeProfile()?->agency_id ?? $user->agency_id,
        )
            ->where('subject_type', (new $class)->getMorphClass())
            ->where('subject_id', $id);

        $order = $request->input('order', 'desc') === 'asc' ? 'asc' : 'desc';
        $paginator = $query->orderBy('created_at', $order)
            ->paginate($this->tailleDePage($request, 50));
        // TCK-4018 (ADR-0044) — ni motif interne ni adresse d'un opérateur de la plateforme.
        $lecture = new LectureDeLAgence($paginator->getCollection());

        return $this->json([
            'data' => $paginator->getCollection()->map(fn (Activity $log) => [
                'id' => $log->id,
                'log_name' => $log->log_name,
                'event' => $log->event,
                'description' => $log->description,
                'causer_type' => $log->causer_type,
                'causer_id' => $log->causer_id,
                // TCK-2763 — l'historique d'un objet dit QUI (l'onglet « Historique » de la fiche d'un
                // bail) : l'identifiant et le nom, comme `index`, mais sans l'adresse. Un acte système
                // ou un auteur supprimé : `null`. La relation est déjà chargée, aucune requête de plus.
                'causer' => $log->causer ? [
                    'id' => $log->causer->getKey(),
                    'name' => $this->nomDeLAuteur($log),
                ] : null,
                'by_platform' => $lecture->estUnGesteDeLaPlateforme($log),
                'subject_type' => $log->subject_type,
                'subject_id' => $log->subject_id,
                'properties' => $lecture->properties($log),
                'created_at' => $this->instant($log->created_at),
            ])->all(),
            'meta' => $this->paginationMeta($paginator),
        ]);
    }

    /**
     * TCK-1261 — `users` n'a pas de colonne `name` : le nom est `full_name`, nul s'il est vide pour
     * que l'écran retombe sur l'adresse (piste d'audit) ou se taise (historique d'un objet).
     */
    private function nomDeLAuteur(Activity $log): ?string
    {
        $causer = $log->causer;

        return ($causer instanceof User ? $causer->full_name : ($causer->name ?? null)) ?: null;
    }

    public function index(IndexAuditLogRequest $request): JsonResponse
    {
        // TCK-305 — l'autorisation court dans IndexAuditLogRequest::authorize(), donc AVANT la
        // validation : un appel non autorisé ET mal formé doit rendre 403, pas 422.
        $authedUser = $request->user();
        // TCK-104 — `agency_admin` can browse the audit dashboard scoped
        // to their own agency. `admin` is preserved for legacy clients.
        AgencyKindGuard::ensureStandardForNonGlobal(
            $authedUser,
            $request->activeProfile()?->agency_id ?? $authedUser->agency_id,
        );

        // Accept legacy flat params (?log_name=, ?event=, ?from=, ?to=, ?causer_id=…)
        // AND spatie-style nested filters (?filter[log_name]=, ?filter[date_from]=…).
        // Validation covers only the flat params; spatie handles its own parsing.
        $filters = $request->validated();

        // Only eager-load causer (the only relation exposed in the response).
        // `subject` is intentionally not loaded to avoid N+1 on heterogeneous morphs.
        $baseQuery = Activity::query()->with('causer');

        // TCK-601 (ADR-0044 §3) — un admin d'agence voit les lignes rattachées à l'agence de son
        // profil actif, quel qu'en soit l'acteur (un admin, le système, un webhook), et aucune autre.
        // Le filtre de TCK-104 portait sur l'ACTEUR : il cachait les actes des admins et laissait
        // passer, chez A, tout ce qu'un bailleur de A et de B faisait chez B.
        AuditScope::apply($baseQuery, $authedUser, $request->activeProfile()?->agency_id ?? $authedUser->agency_id);

        // Flat-param path (back-compat with /api/audit-log callers that predate
        // spatie/query-builder adoption on this endpoint).
        if (! empty($filters['log_name'])) {
            $baseQuery->where('log_name', $filters['log_name']);
        }

        if (! empty($filters['event'])) {
            $baseQuery->where('event', $filters['event']);
        }

        if (! empty($filters['causer_id'])) {
            $baseQuery->where('causer_id', $filters['causer_id']);
        }

        if (! empty($filters['causer_type'])) {
            $baseQuery->where('causer_type', $filters['causer_type']);
        }

        if (! empty($filters['subject_type'])) {
            $baseQuery->where('subject_type', $filters['subject_type']);
        }

        if (! empty($filters['subject_id'])) {
            $baseQuery->where('subject_id', $filters['subject_id']);
        }

        if (! empty($filters['from'])) {
            $baseQuery->where('created_at', '>=', DateBoundaryFilter::normalize($filters['from'], false));
        }

        if (! empty($filters['to'])) {
            $baseQuery->where('created_at', '<=', DateBoundaryFilter::normalize($filters['to'], true));
        }

        // Spatie-style nested filters: allow `filter[causer_id]=`, `filter[event]=`,
        // `filter[log_name]=`, `filter[subject_type]=`, `filter[subject_id]=`,
        // and the date range via `filter[date_from]` / `filter[date_to]`.
        $query = QueryBuilder::for($baseQuery, $request)
            ->allowedFilters(
                AllowedFilter::exact('log_name'),
                AllowedFilter::exact('event'),
                AllowedFilter::custom('causer_id', new ExactIdentifierFilter),
                AllowedFilter::exact('causer_type'),
                AllowedFilter::exact('subject_type'),
                AllowedFilter::custom('subject_id', new ExactIdentifierFilter),
                AllowedFilter::custom('date_from', new DateBoundaryFilter('created_at', false)),
                AllowedFilter::custom('date_to', new DateBoundaryFilter('created_at', true)),
                AllowedFilter::callback('search', function (Builder $q, mixed $value): void {
                    // P216.05 (TCK-2244, ADR-0075) — `filter[search][]=…` vaut une recherche absente.
                    $value = ParametreUnique::valeur($value);
                    if ($value === null) {
                        return;
                    }
                    // TCK-1840 (P186.02) — insensible à la casse, `%` et `_` littéraux (forme de TCK-600).
                    $q->whereRaw(CaseInsensitive::sql('description').' like ?', ['%'.addcslashes(CaseInsensitive::fold($value), '\\%_').'%']);
                    // TCK-1401 (P151.01) — texte libre : sans délimiteur, spatie découpe « Diop, Awa » en tableau.
                })->delimiter(''),
            );

        $order = ($filters['order'] ?? 'desc') === 'asc' ? 'asc' : 'desc';
        $paginator = $query->orderBy('created_at', $order)
            ->paginate((int) ($filters['per_page'] ?? 50));

        // TCK-4018 (ADR-0044) — ni motif interne ni adresse d'un opérateur de la plateforme.
        $lecture = new LectureDeLAgence($paginator->getCollection());
        $data = $paginator->getCollection()->map(function (Activity $log) use ($lecture): array {
            return [
                'id' => $log->id,
                'log_name' => $log->log_name,
                'event' => $log->event,
                'description' => $log->description,
                'causer_type' => $log->causer_type,
                'causer_id' => $log->causer_id,
                'causer' => $log->causer ? [
                    'id' => $log->causer->getKey(),
                    'name' => $this->nomDeLAuteur($log),
                    'email' => $lecture->adresse($log),
                ] : null,
                'by_platform' => $lecture->estUnGesteDeLaPlateforme($log),
                'subject_type' => $log->subject_type,
                'subject_id' => $log->subject_id,
                'properties' => $lecture->properties($log),
                // TCK-4022 (P348.03) — ce que l'écran montre d'une ligne ouverte.
                ...$lecture->motifEtReference($log),
                'created_at' => $this->instant($log->created_at),
            ];
        })->all();

        return $this->paginated($paginator, $data);
    }
}
