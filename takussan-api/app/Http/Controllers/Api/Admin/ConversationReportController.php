<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\HandleConversationReportsRequest;
use App\Http\Requests\Api\Admin\IndexConversationReportThreadsRequest;
use App\Models\Conversation;
use App\Models\ConversationReport;
use App\Services\Admin\ConversationReportThreads;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/**
 * TCK-2859 (ADR-0114 § 2) — les signalements de conversation dans la console. Routes sans geste
 * déclaré, donc au seul `super_admin` (ADR-0047). Jamais le contenu des messages.
 *
 * TCK-3051 (ADR-0114 § 2, amendement du 2026-12-03 ; ADR-0142 § 5) — la lecture se fait PAR FIL
 * ({@see ConversationReportThreads}) et la décision vaut pour le fil : elle ferme tous ses
 * signalements ouverts d'une même issue DÉCLARÉE. Elle n'exécute rien — ni blocage, ni retrait, ni
 * notification, ni sanction sur le fil.
 */
class ConversationReportController extends Controller
{
    public function __construct(private readonly ConversationReportThreads $threads) {}

    /** `GET /api/admin/conversation-reports` — un fil par ligne, `meta.counts = {open, handled}`. */
    public function index(IndexConversationReportThreadsRequest $request): JsonResponse
    {
        $filters = $request->validated('filter') ?? [];
        $page = $this->threads->paginate([
            'status' => $filters['status'] ?? null,
            'reason' => $filters['reason'] ?? null,
            'agency_id' => isset($filters['agency_id']) ? (int) $filters['agency_id'] : null,
            'sort' => $request->validated('sort'),
        ], $this->tailleDePage($request, 25, 100));

        return $this->paginated(
            $page,
            $this->threads->present(collect($page->items())),
            ['counts' => $this->threads->counts()],
        );
    }

    /**
     * `POST /api/admin/conversation-reports/conversations/{conversation}/handle` — la décision sur le
     * fil. Sous verrou des signalements ouverts (par `id` croissant) : deux décisions simultanées,
     * une seule réussit, l'autre lit 0 ligne ouverte et rend 409.
     */
    public function handle(HandleConversationReportsRequest $request, Conversation $conversation): JsonResponse
    {
        $data = $request->validated();
        $operator = $request->user();
        $outcome = $data['outcome'];
        $note = $data['note'] ?? null;

        DB::transaction(function () use ($conversation, $operator, $outcome, $note): void {
            $ids = ConversationReport::query()
                ->where('conversation_id', $conversation->id)
                ->open()
                ->orderBy('id')
                ->lockForUpdate()
                ->pluck('id')
                ->all();

            abort_code_if($ids === [], 409, 'conversation_report.already_handled');

            ConversationReport::query()->whereIn('id', $ids)->update([
                'handled_at' => now(),
                'handled_by_id' => $operator->id,
                'outcome' => $outcome,
                'outcome_note' => $note,
                'updated_at' => now(),
            ]);

            // Le journal nomme le fil, les signalements fermés et l'issue : aucun texte de message,
            // ni le titre du fil, ni le motif de l'opérateur.
            activity('Admin')
                ->performedOn($conversation)
                ->causedBy($operator)
                ->withProperties([
                    'conversation_id' => $conversation->id,
                    'report_ids' => $ids,
                    'outcome' => $outcome,
                ])
                ->event('conversation_reports_handled')
                ->log('Signalements de conversation traités');

        });

        return $this->json(['data' => $this->threads->presentOne($conversation->id)]);
    }
}
