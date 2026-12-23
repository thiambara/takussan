<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\DecideBatchModerationQueueRequest;
use App\Http\Requests\Api\Admin\DecideModerationQueueRequest;
use App\Http\Requests\Api\Admin\IndexModerationDossiersRequest;
use App\Http\Requests\Api\Admin\IndexModerationQueueRequest;
use App\Http\Resources\Api\Admin\ModerationItemResource;
use App\Services\Admin\UnifiedModerationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ModerationQueueController extends Controller
{
    public function __construct(private readonly UnifiedModerationService $service) {}

    public function index(IndexModerationQueueRequest $request): JsonResponse
    {
        $data = $request->validated();

        $filters = $data['filter'] ?? [];
        $paginator = $this->service->paginate(
            $filters,
            (string) ($data['sort'] ?? '-reported_at'),
            (int) ($data['per_page'] ?? 20),
        );

        // P199.02 (TCK-2165) — les comptes par type de la file entière, que les tuiles lisent.
        return $this->paginated(
            $paginator,
            ModerationItemResource::collection($paginator)->toArray($request),
            ['counts' => $this->service->countsByType($filters)],
        );
    }

    /**
     * TCK-3050 — `GET /api/admin/moderation/dossiers` : un DOSSIER par objet jugé (un bien et toutes
     * ses sources ouvertes, ou un avis), avec ce qu'il faut voir pour trancher. Plus ancien d'abord
     * par défaut. `meta.counts` compte des dossiers par onglet, `meta.overdue` ceux de la file
     * filtrée de plus de 7 jours, `meta.last_decision` la dernière décision du journal.
     */
    public function dossiers(IndexModerationDossiersRequest $request): JsonResponse
    {
        $data = $request->validated();
        $filters = $data['filter'] ?? [];

        $paginator = $this->service->paginateDossiers(
            $filters,
            (string) ($data['sort'] ?? 'oldest'),
            (int) ($data['per_page'] ?? 20),
        );

        return $this->paginated($paginator, $paginator->getCollection()->all(), $this->service->dossierMeta($filters));
    }

    public function decide(DecideModerationQueueRequest $request, string $id): JsonResponse
    {
        $data = $request->validated();

        return $this->json([
            'data' => $this->service->decide(
                $id,
                $request->user(),
                $data['decision'],
                $data['reason'] ?? null,
                $data['reason_code'] ?? null,
            ),
        ]);
    }

    /** TCK-597 — `POST /api/admin/moderation/decide-batch` : un résultat par élément. */
    public function decideBatch(DecideBatchModerationQueueRequest $request): JsonResponse
    {
        $data = $request->validated();

        return $this->json([
            'data' => $this->service->decideBatch(
                $data['ids'],
                $request->user(),
                $data['decision'],
                $data['reason'] ?? null,
                $data['reason_code'] ?? null,
            ),
        ]);
    }

    /** TCK-597 — `POST /api/admin/moderation/{id}/claim` : prendre l'élément pour 10 minutes. */
    public function claim(Request $request, string $id): JsonResponse
    {
        $claim = $this->service->claim($id, $request->user());

        return $this->json(['data' => [
            'id' => $id,
            // TCK-3050 — le nom sans coordonnée (`support` lit la file).
            'by' => ['id' => $claim->claimed_by_id, 'name' => $claim->claimedBy?->nameWithoutContact()],
            'claimed_at' => $this->instant($claim->claimed_at),
            'expires_at' => $this->instant($claim->expires_at),
        ]]);
    }

    /** TCK-597 — `DELETE /api/admin/moderation/{id}/claim` : rendre sa prise. */
    public function release(Request $request, string $id): JsonResponse
    {
        $this->service->release($id, $request->user());

        return $this->json(null, 204);
    }
}
