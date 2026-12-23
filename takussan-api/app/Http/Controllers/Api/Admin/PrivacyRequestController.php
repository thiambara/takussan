<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\StorePrivacyRequestRequest;
use App\Http\Requests\Api\Admin\UpdatePrivacyRequestRequest;
use App\Http\Resources\PrivacyRequestResource;
use App\Models\DataExport;
use App\Models\Enums\PrivacyRequestStatus;
use App\Models\PrivacyRequest;
use App\Services\Account\AccountDeletionService;
use App\Services\Admin\PersonWho;
use App\Services\Audit\ActivityLabels;
use App\Services\Export\ExportWriter;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Spatie\Activitylog\Models\Activity;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * TCK-601 (ADR-0044 §4) — le registre des demandes de droits : la console les suit par échéance,
 * en saisit une reçue hors de l'application, la fait avancer jusqu'à sa réponse (avec preuve), et
 * exporte le registre. Super-admin seul.
 */
class PrivacyRequestController extends Controller
{
    /** Colonnes de l'export : ce que la CDP demanderait à lire, rien de plus. */
    private const EXPORT_COLUMNS = [
        'id', 'type', 'channel', 'status', 'requester_name', 'requester_contact', 'user_id',
        'received_at', 'due_at', 'answered_at', 'response_summary', 'handled_by', 'proof',
    ];

    public function index(Request $request): JsonResponse
    {
        $this->authorize('viewAny', PrivacyRequest::class);

        $perPage = max(1, min((int) $request->query('per_page', 25), 100));
        $entries = PrivacyRequest::buildQuery(request: $request)
            // TCK-3081 — la personne, l'export et l'effacement liés, résolus par lot.
            ->with(['handler', 'media', 'user', 'dataExport', 'accountDeletionRequest'])
            ->defaultSort('due_at')
            ->paginate($perPage);
        $this->resolveLinks($entries->getCollection());

        // TCK-3081 — les compteurs de la colonne (le même scope que le filtre), et le délai légal pour que le
        // dialogue de saisie annonce l'échéance sans le recopier.
        return $this->paginated($entries, PrivacyRequestResource::collection($entries)->resolve($request), [
            'counts' => [
                'open' => PrivacyRequest::query()->whereIn('status', [PrivacyRequestStatus::Received->value, PrivacyRequestStatus::InProgress->value])->count(),
                'urgent_7' => PrivacyRequest::query()->dueWithin(7)->count(),
                'overdue' => PrivacyRequest::query()->overdue()->count(),
            ],
            'deadline_days' => (int) config('privacy.rights_request_deadline_days', 30),
        ]);
    }

    /**
     * TCK-3081 — `GET admin/privacy-requests/{id}/activity` : le journal de la demande (enregistrée, prise, export
     * préparé, répondue), au contrat du résolveur par lot.
     */
    public function activity(Request $request, PrivacyRequest $privacyRequest, ActivityLabels $labels): JsonResponse
    {
        $this->authorize('viewAny', PrivacyRequest::class);

        $page = Activity::query()
            ->where(function ($q) use ($privacyRequest): void {
                $q->where(fn ($inner) => $inner
                    ->where('subject_type', $privacyRequest->getMorphClass())
                    ->where('subject_id', $privacyRequest->id));
                if ($privacyRequest->data_export_id !== null) {
                    $q->orWhere(fn ($inner) => $inner
                        ->where('subject_type', (new DataExport)->getMorphClass())
                        ->where('subject_id', $privacyRequest->data_export_id));
                }
            })
            ->orderBy('created_at')
            ->orderBy('id')
            ->paginate(max(1, min((int) $request->query('per_page', 50), 100)));

        return $this->paginated($page, $labels->resolve($page->getCollection()));
    }

    /** @param  Collection<int, PrivacyRequest>  $entries */
    private function resolveLinks(Collection $entries): void
    {
        $who = app(PersonWho::class)->forUserIds($entries->pluck('user_id')->filter());
        $deletions = app(AccountDeletionService::class);
        foreach ($entries as $entry) {
            $entry->setAttribute('admin_who', $entry->user_id !== null ? ($who[(int) $entry->user_id] ?? []) : []);
            if ($entry->accountDeletionRequest !== null && $entry->user !== null && $entry->accountDeletionRequest->executed_at === null) {
                $entry->setAttribute('admin_obligations', $deletions->obligationCounts($entry->user));
            }
        }
    }

    public function store(StorePrivacyRequestRequest $request): JsonResponse
    {
        $data = $request->validatedAvecInstants();
        $entry = PrivacyRequest::query()->create($data + [
            'received_at' => $data['received_at'] ?? now(),
            'status' => PrivacyRequestStatus::Received,
            'handled_by' => $request->user()->id,
        ]);

        // TCK-3081 — la même ligne que l'index : personne reconnue, liens résolus.
        $entry->load(['handler', 'user', 'dataExport', 'accountDeletionRequest']);
        $this->resolveLinks(new Collection([$entry]));

        return $this->json(['data' => (new PrivacyRequestResource($entry))->resolve($request)], 201);
    }

    public function update(UpdatePrivacyRequestRequest $request, PrivacyRequest $privacyRequest): JsonResponse
    {
        $status = $request->has('status') ? PrivacyRequestStatus::from($request->validated('status')) : null;

        // Une demande close (répondue, rejetée, retirée) ne se rouvre pas : on en ouvre une autre.
        if ($status !== null && $status !== $privacyRequest->status && ! $privacyRequest->status->isOpen()) {
            abort_code(422, 'privacy.request_closed');
        }

        // P147.08 (TCK-1435) — une entrée liée ne se clôt pas à la main tant que sa demande vit :
        // l'effacement s'exécutait ensuite, et le registre gardait le statut posé à la main.
        if ($status !== null && ! $status->isOpen() && $privacyRequest->status->isOpen() && $privacyRequest->linkedRequestIsPending()) {
            abort_code(422, 'privacy.request_linked_pending');
        }

        // TCK-3089 — « Rattacher un compte » : seulement une demande qui n'en a pas ; jamais un changement de compte.
        $userId = $request->has('user_id') ? (int) $request->validated('user_id') : null;
        if ($userId !== null && $privacyRequest->user_id !== null && (int) $privacyRequest->user_id !== $userId) {
            abort_code(422, 'privacy.request_already_linked');
        }
        if ($userId !== null) {
            $privacyRequest->user_id = $userId;
        }

        $privacyRequest->fill($request->safe()->only(['response_summary']));
        $privacyRequest->handled_by = $request->user()->id;
        if ($status !== null) {
            $privacyRequest->status = $status;
            if ($status === PrivacyRequestStatus::Answered && $privacyRequest->answered_at === null) {
                $privacyRequest->answered_at = now();
            }
        }
        // TCK-3264 (P272.08) — la réponse et sa preuve, ou rien : une demande close ne se rouvre pas, et
        // l'export citait une preuve jamais enregistrée. Le fichier en dernier : le disque ne revient pas en arrière.
        DB::transaction(function () use ($privacyRequest, $request): void {
            $privacyRequest->save();

            if ($request->hasFile('proof')) {
                $privacyRequest->addMediaFromRequest('proof')->toMediaCollection('proof');
            }
        });

        // TCK-3081 — la même ligne que l'index : personne reconnue, obligations de l'effacement lues, pas supposées.
        $privacyRequest->refresh()->load(['handler', 'media', 'user', 'dataExport', 'accountDeletionRequest']);
        $this->resolveLinks(new Collection([$privacyRequest]));

        return $this->json(['data' => (new PrivacyRequestResource($privacyRequest))->resolve($request)]);
    }

    public function export(Request $request, ExportWriter $writer): StreamedResponse
    {
        $this->authorize('export', PrivacyRequest::class);

        $rows = PrivacyRequest::query()->with(['handler', 'media'])->orderBy('due_at')->orderBy('id')->get()
            ->map(fn (PrivacyRequest $entry) => [
                'id' => $entry->id,
                'type' => $entry->type->value,
                'channel' => $entry->channel->value,
                'status' => $entry->status->value,
                'requester_name' => $entry->requester_name,
                'requester_contact' => $entry->requester_contact,
                'user_id' => $entry->user_id,
                'received_at' => $this->instant($entry->received_at),
                'due_at' => $this->instant($entry->due_at),
                'answered_at' => $this->instant($entry->answered_at),
                'response_summary' => $entry->response_summary,
                'handled_by' => $entry->handler?->full_name,
                'proof' => $entry->getFirstMedia('proof')?->file_name,
            ])->all();

        activity(PrivacyRequest::LOG_NAME)
            ->causedBy($request->user())
            ->event('privacy_register_exported')
            ->withProperties(['count' => count($rows)])
            ->log('privacy_register_exported');

        return $writer->csv([
            'columns' => self::EXPORT_COLUMNS,
            'rows' => $rows,
            'filename' => 'registre-demandes-de-droits-'.now()->format('Ymd'),
        ]);
    }
}
