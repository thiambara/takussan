<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\IndexIntegrationsRequest;
use App\Http\Requests\Api\Admin\UpdateIntegrationRequest;
use App\Models\Integration;
use App\Services\Admin\IntegrationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class IntegrationController extends Controller
{
    public function __construct(private readonly IntegrationService $integrations) {}

    /**
     * TCK-3076 — `filter[agency_id]`, `filter[provider]`, `filter[status]` ; `meta: { total, failing }`.
     */
    public function index(IndexIntegrationsRequest $request): JsonResponse
    {
        return $this->json($this->integrations->all($request->filters()));
    }

    public function show(Integration $integration): JsonResponse
    {
        return $this->json(['data' => $this->integrations->show($integration)]);
    }

    public function schema(Integration $integration): JsonResponse
    {
        return $this->json(['data' => $this->integrations->schema($integration)]);
    }

    public function update(UpdateIntegrationRequest $request, Integration $integration): JsonResponse
    {
        $data = $request->validated();

        return $this->json(['data' => $this->integrations->update($integration, $data, $request->user())]);
    }

    public function test(Request $request, Integration $integration): JsonResponse
    {
        return $this->json(['data' => $this->integrations->test($integration, $request->user())]);
    }

    public function webhooks(Integration $integration): JsonResponse
    {
        $paginator = $this->integrations->webhooks($integration);

        return $this->json([
            'data' => collect($paginator->items())->map(fn ($log) => [
                'id' => $log->id,
                'status' => $log->status,
                'direction' => $log->direction,
                'event_type' => $log->event_type,
                'payload' => $log->payload,
                // TCK-602 — ce que le journal sait du traitement (jamais le corps ni les en-têtes).
                'http_status' => $log->http_status,
                'error_code' => $log->error_code,
                'matched_count' => $log->matched_count,
                'processed_at' => $this->instant($log->processed_at),
                'created_at' => $this->instant($log->created_at),
            ])->all(),
            'meta' => $this->paginationMeta($paginator),
        ]);
    }
}
