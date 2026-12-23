<?php

namespace App\Services\Admin;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Conversation;
use App\Models\ConversationReport;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Property;
use App\Models\User;
use App\Services\Messaging\EquipeDuFil;
use BackedEnum;
use Carbon\Carbon;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3051 (ADR-0114 § 2, amendement du 2026-12-03 ; ADR-0142 § 5) — les signalements de
 * conversation lus PAR FIL : un fil est « à traiter » s'il porte au moins un signalement sans
 * `handled_at`, « traité » sinon.
 *
 * Ce que rend un fil : son type, son agence, son bien, son bail ; ses participants (nom sans
 * coordonnées, rôle CODÉ) ; ses signalements ; la dernière décision quand il est traité ; les
 * antécédents des personnes visées sur 90 jours.
 *
 * ⚠️ **Jamais le contenu des messages** : ni `messages.*`, ni `last_message_preview`, ni `subject` (le
 * titre du fil, qu'un participant peut écrire). Les conversations se lisent par colonnes nommées
 * ({@see self::CONVERSATION_COLUMNS}). Toute personne est rendue par `{id, name}` avec
 * {@see User::nameWithoutContact()} : jamais un e-mail ni un téléphone.
 */
class ConversationReportThreads
{
    public const SORTS = ['oldest', '-latest'];

    public const STATUSES = ['open', 'handled'];

    /** Les antécédents : au plus 5 fils, sur 90 jours. */
    public const PRIOR_MAX = 5;

    public const PRIOR_DAYS = 90;

    /** Les seules colonnes d'une conversation que la console lit — ni `subject`, ni `last_message_*`. */
    private const CONVERSATION_COLUMNS = ['id', 'type', 'property_id', 'lease_id', 'subject_type', 'subject_id'];

    /**
     * Les fils signalés, un par ligne, filtrés et triés. `meta.counts` n'est filtré par rien : c'est le
     * compte de l'accueil ({@see self::openCount()}).
     *
     * @param  array{status?: string|null, reason?: string|null, agency_id?: int|null, sort?: string|null}  $filters
     */
    public function paginate(array $filters, int $perPage): LengthAwarePaginator
    {
        $status = $filters['status'] ?? 'open';
        $threads = DB::query()->fromSub($this->aggregate($filters['reason'] ?? null, $filters['agency_id'] ?? null), 't');

        $status === 'handled'
            ? $threads->where('t.open_count', 0)
            : $threads->where('t.open_count', '>', 0);

        if (($filters['sort'] ?? 'oldest') === '-latest') {
            $threads->orderByDesc('t.latest_at')->orderByDesc('t.conversation_id');
        } else {
            // Le plus ancien signalement OUVERT d'abord ; un fil traité, par son plus ancien signalement.
            $threads->orderByRaw('COALESCE(t.oldest_open_at, t.oldest_at) ASC')->orderBy('t.conversation_id');
        }

        return $threads->paginate($perPage);
    }

    /** @return array{open: int, handled: int} le nombre de FILS de chaque état */
    public function counts(): array
    {
        $row = DB::query()->fromSub($this->aggregate(null, null), 't')
            ->selectRaw('COUNT(*) FILTER (WHERE t.open_count > 0) AS open, COUNT(*) FILTER (WHERE t.open_count = 0) AS handled')
            ->first();

        return ['open' => (int) ($row->open ?? 0), 'handled' => (int) ($row->handled ?? 0)];
    }

    /** Le compte de l'accueil (TCK-3038, file `conversation_reports`) : les fils à traiter. */
    public function openCount(): int
    {
        return $this->counts()['open'];
    }

    /** TCK-3038 — le signalement ouvert le plus ancien, tous fils confondus (le « plus ancien » de la file). */
    public function oldestOpenAt(): ?string
    {
        $oldest = DB::query()->fromSub($this->aggregate(null, null), 't')->min('t.oldest_open_at');

        return $oldest === null ? null : (string) $oldest;
    }

    /** Un fil, sous la forme de la lecture (la réponse de la décision). */
    public function presentOne(int $conversationId): array
    {
        $row = DB::query()->fromSub($this->aggregate(null, null), 't')->where('t.conversation_id', $conversationId)->first();

        return $this->present(collect([$row]))->first();
    }

    /**
     * Les fils de la page, en lots : aucune requête par fil.
     *
     * @param  Collection<int,object>  $rows  lignes de {@see self::aggregate()}
     * @return Collection<int,array<string,mixed>>
     */
    public function present(Collection $rows): Collection
    {
        $ids = $rows->pluck('conversation_id')->map(fn ($id) => (int) $id)->values();
        if ($ids->isEmpty()) {
            return collect();
        }

        $conversations = Conversation::withTrashed()->whereIn('id', $ids)->get(self::CONVERSATION_COLUMNS)->keyBy('id');
        $agencyOf = DB::table('conversations as c')->whereIn('c.id', $ids)
            ->selectRaw('c.id, '.EquipeDuFil::agenceSql('c').' AS agency_id')
            ->pluck('agency_id', 'id')->map(fn ($a) => $a === null ? null : (int) $a);

        // Le sujet du fil peut porter le bail ou l'intervention qui l'ont ouvert.
        $maintenanceIds = $conversations->filter(fn (Conversation $c) => $c->subject_type === 'maintenance_request')->pluck('subject_id');
        $maintenances = MaintenanceRequest::withTrashed()->whereIn('id', $maintenanceIds)
            ->get(['id', 'property_id', 'lease_id', 'assigned_to'])->keyBy('id');
        $leaseIdOf = $conversations->mapWithKeys(fn (Conversation $c) => [$c->id => $c->lease_id
            ?? ($c->subject_type === 'lease' ? $c->subject_id : null)
            ?? ($c->subject_type === 'maintenance_request' ? $maintenances->get($c->subject_id)?->lease_id : null)]);
        $leases = Lease::withTrashed()->whereIn('id', $leaseIdOf->filter()->values())
            ->with(['tenant' => fn ($q) => $q->select(['id', 'user_id'])])
            ->get(['id', 'reference_number', 'property_id', 'agency_id', 'landlord_id', 'tenant_id'])->keyBy('id');
        $propertyIdOf = $conversations->mapWithKeys(fn (Conversation $c) => [$c->id => $c->property_id
            ?? $leases->get($leaseIdOf[$c->id] ?? 0)?->property_id
            ?? ($c->subject_type === 'maintenance_request' ? $maintenances->get($c->subject_id)?->property_id : null)]);
        $properties = Property::withTrashed()->whereIn('id', $propertyIdOf->filter()->values())
            ->get(['id', 'title', 'reference_number', 'user_id', 'agency_id'])->keyBy('id');

        $participantRows = DB::table('conversation_participants')->whereIn('conversation_id', $ids)
            ->orderBy('id')->get(['conversation_id', 'user_id']);
        $reports = ConversationReport::query()->whereIn('conversation_id', $ids)
            ->orderBy('created_at')->orderBy('id')->get();

        $userIds = $participantRows->pluck('user_id')
            ->merge($reports->pluck('reporter_id'))->merge($reports->pluck('handled_by_id'))
            ->filter()->map(fn ($id) => (int) $id)->unique()->values();
        $users = User::query()->whereIn('id', $userIds)->get()->keyBy('id');

        $participantIds = $participantRows->pluck('user_id')->map(fn ($id) => (int) $id)->unique()->values();
        $roles = new ConversationParticipantRoles($participantIds, $agencyOf->filter()->values());
        $agencyIds = $agencyOf->filter()->merge($roles->staffAgencyIds())->unique()->values();
        $agencies = DB::table('agencies')->whereIn('id', $agencyIds)->pluck('name', 'id');

        $participantsOf = $participantRows->groupBy('conversation_id');
        $reportsOf = $reports->groupBy('conversation_id');
        $targetsOf = $ids->mapWithKeys(function (int $id) use ($participantsOf, $reportsOf) {
            $reporters = $reportsOf->get($id, collect())->pluck('reporter_id')->map(fn ($r) => (int) $r)->all();

            return [$id => $participantsOf->get($id, collect())->pluck('user_id')->map(fn ($u) => (int) $u)
                ->reject(fn (int $u) => in_array($u, $reporters, true))->unique()->values()->all()];
        });
        $prior = $this->prior($targetsOf, $users);

        $person = fn (?int $id): ?array => $id === null ? null
            : ['id' => $id, 'name' => $users->get($id)?->nameWithoutContact() ?? '—'];

        return $rows->map(function (object $row) use (
            $conversations, $agencyOf, $agencies, $leaseIdOf, $leases, $propertyIdOf, $properties, $maintenances,
            $participantsOf, $reportsOf, $users, $roles, $prior, $person
        ): array {
            $id = (int) $row->conversation_id;
            /** @var Conversation|null $conversation */
            $conversation = $conversations->get($id);
            $agencyId = $agencyOf->get($id);
            $lease = $leases->get($leaseIdOf->get($id) ?? 0);
            $property = $properties->get($propertyIdOf->get($id) ?? 0);
            $maintenance = $conversation?->subject_type === 'maintenance_request' ? $maintenances->get($conversation->subject_id) : null;
            $own = $reportsOf->get($id, collect());
            $isOpen = (int) $row->open_count > 0;
            $last = $isOpen ? null : $own->filter(fn (ConversationReport $r) => $r->handled_at !== null)
                ->sortBy([['handled_at', 'desc'], ['id', 'desc']])->first();

            $participants = $participantsOf->get($id, collect())->pluck('user_id')->map(fn ($u) => (int) $u)->unique()->values()
                ->map(function (int $userId) use ($users, $roles, $agencyId, $lease, $property, $maintenance, $agencies) {
                    [$role, $roleAgency] = $roles->of($userId, $agencyId, $lease, $property, $maintenance);

                    return [
                        'id' => $userId,
                        'name' => $users->get($userId)?->nameWithoutContact() ?? '—',
                        'role' => $role,
                        'agency_name' => $roleAgency !== null ? ($agencies->get($roleAgency) ?? null) : null,
                    ];
                })->all();

            return [
                'conversation' => [
                    'id' => $id,
                    'type' => $conversation?->type instanceof BackedEnum ? $conversation->type->value : $conversation?->type,
                    'participants_count' => count($participants),
                    'agency' => $agencyId !== null ? ['id' => $agencyId, 'name' => $agencies->get($agencyId)] : null,
                    'property' => $property !== null
                        ? ['id' => $property->id, 'title' => $property->title, 'reference' => $property->reference_number]
                        : null,
                    'lease' => $lease !== null ? ['id' => $lease->id, 'reference' => $lease->reference_number] : null,
                ],
                'participants' => $participants,
                'reports' => $own->map(fn (ConversationReport $r) => [
                    'id' => $r->id,
                    'reporter' => $person((int) $r->reporter_id),
                    'reason' => $r->reason,
                    'comment' => $r->comment,
                    'created_at' => BaseResource::instantOnWire($r->created_at),
                    'handled_at' => BaseResource::instantOnWire($r->handled_at),
                    'outcome' => $r->outcome,
                ])->values()->all(),
                'reports_count' => (int) $row->reports_count,
                'oldest_at' => BaseResource::instantOnWire(Carbon::parse($row->oldest_at)),
                'latest_at' => BaseResource::instantOnWire(Carbon::parse($row->latest_at)),
                'status' => $isOpen ? 'open' : 'handled',
                'handled' => $last !== null ? [
                    'by' => $person($last->handled_by_id),
                    'at' => BaseResource::instantOnWire($last->handled_at),
                    'outcome' => $last->outcome,
                    'note' => $last->outcome_note,
                ] : null,
                'prior' => $prior->get($id, []),
            ];
        })->values();
    }

    /**
     * Une ligne par fil signalé : comptes et bornes. `reason` : au moins un signalement de ce motif ;
     * `agency_id` : l'agence du fil ({@see EquipeDuFil::agenceSql()}).
     */
    private function aggregate(?string $reason, ?int $agencyId): QueryBuilder
    {
        $query = DB::table('conversation_reports as r')
            ->join('conversations as c', 'c.id', '=', 'r.conversation_id')
            ->groupBy('r.conversation_id')
            ->selectRaw('r.conversation_id, COUNT(*) AS reports_count,'
                .' COUNT(*) FILTER (WHERE r.handled_at IS NULL) AS open_count,'
                .' MIN(r.created_at) AS oldest_at, MAX(r.created_at) AS latest_at,'
                .' MIN(r.created_at) FILTER (WHERE r.handled_at IS NULL) AS oldest_open_at');

        if ($reason !== null) {
            $query->havingRaw('BOOL_OR(r.reason = ?)', [$reason]);
        }
        if ($agencyId !== null) {
            $query->whereRaw(EquipeDuFil::agenceSql('c').' = ?', [$agencyId]);
        }

        return $query;
    }

    /**
     * Les antécédents : pour chaque fil, les AUTRES fils signalés sur 90 jours où figure une personne
     * visée — et où elle est visée aussi (participante, pas signalante) : qui signale souvent n'en
     * reçoit pas d'antécédents. Au plus 5 par fil, du plus récent au plus ancien ; l'issue est celle
     * de la dernière décision du fil, `null` tant qu'il est à traiter.
     *
     * @param  Collection<int,list<int>>  $targetsOf
     * @param  Collection<int,User>  $users
     * @return Collection<int,list<array<string,mixed>>>
     */
    private function prior(Collection $targetsOf, Collection $users): Collection
    {
        $targets = $targetsOf->flatten()->unique()->values();
        if ($targets->isEmpty()) {
            return collect();
        }

        $hits = DB::table('conversation_reports as r')
            ->join('conversation_participants as cp', 'cp.conversation_id', '=', 'r.conversation_id')
            ->whereIn('cp.user_id', $targets)
            ->where('r.created_at', '>=', now()->subDays(self::PRIOR_DAYS))
            ->whereNotExists(fn ($q) => $q->from('conversation_reports as r2')
                ->whereColumn('r2.conversation_id', 'r.conversation_id')
                ->whereColumn('r2.reporter_id', 'cp.user_id'))
            ->groupBy('cp.user_id', 'r.conversation_id')
            ->selectRaw('cp.user_id, r.conversation_id, MAX(r.created_at) AS reported_at')
            ->get();
        if ($hits->isEmpty()) {
            return collect();
        }

        // L'état et la dernière issue de ces fils, sur TOUS leurs signalements.
        $states = DB::table('conversation_reports')
            ->whereIn('conversation_id', $hits->pluck('conversation_id')->unique())
            ->groupBy('conversation_id')
            ->selectRaw('conversation_id, COUNT(*) FILTER (WHERE handled_at IS NULL) AS open_count,'
                .' (ARRAY_AGG(outcome ORDER BY handled_at DESC NULLS LAST, id DESC))[1] AS outcome')
            ->get()->keyBy('conversation_id');

        $missing = $hits->pluck('user_id')->map(fn ($id) => (int) $id)->diff($users->keys());
        if ($missing->isNotEmpty()) {
            $users = $users->union(User::query()->whereIn('id', $missing)->get()->keyBy('id'));
        }

        return $targetsOf->map(fn (array $ids, int $conversationId) => $hits
            ->filter(fn (object $h) => (int) $h->conversation_id !== $conversationId && in_array((int) $h->user_id, $ids, true))
            ->sortByDesc('reported_at')
            ->take(self::PRIOR_MAX)
            ->map(function (object $h) use ($states, $users) {
                $state = $states->get($h->conversation_id);

                return [
                    'user_id' => (int) $h->user_id,
                    'name' => $users->get((int) $h->user_id)?->nameWithoutContact() ?? '—',
                    'conversation_id' => (int) $h->conversation_id,
                    'reported_at' => BaseResource::instantOnWire(Carbon::parse($h->reported_at)),
                    'outcome' => $state !== null && (int) $state->open_count === 0 ? $state->outcome : null,
                ];
            })->values()->all());
    }
}
