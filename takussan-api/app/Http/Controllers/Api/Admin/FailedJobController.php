<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Admin\ListFailedJobsRequest;
use App\Http\Requests\Admin\RetryFailedJobRequest;
use App\Services\Admin\FailedJobService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class FailedJobController extends Controller
{
    public function __construct(private readonly FailedJobService $service) {}

    public function index(ListFailedJobsRequest $request): JsonResponse
    {
        $paginator = $this->service->paginate(['queue' => $this->file($request)], $request->taillePage());

        return $this->paginated($paginator, $paginator->items());
    }

    /** TCK-3071 — les échecs groupés par type de tâche (`filter[queue]` comme la liste). */
    public function groups(ListFailedJobsRequest $request): JsonResponse
    {
        return $this->json($this->service->groups(['queue' => $this->file($request)]));
    }

    /** `filter[queue]` : une chaîne seulement — une valeur en liste ne filtre rien plutôt que d'accuser le serveur. */
    private function file(Request $request): ?string
    {
        $queue = $request->input('filter.queue');

        return is_string($queue) && $queue !== '' ? $queue : null;
    }

    public function show(int $id): JsonResponse
    {
        return $this->json(['data' => $this->service->find($id), 'warning' => 'Payload complet potentiellement sensible.']);
    }

    public function retry(RetryFailedJobRequest $request, int $id): JsonResponse
    {
        // TCK-3071 — 409 `failed_job.replay_unsafe` sur une tâche non sûre, sauf `force` ; journalisé avec `force`.
        $force = $request->force();
        $job = $this->service->retry($id, $force);

        activity('Admin')
            ->causedBy($request->user())
            ->event('super_admin_job_retried')
            ->withProperties(['failed_job_id' => $id, 'force' => $force, 'type' => $job['type'], 'replay' => $job['replay']])
            ->log('Job échoué rejoué');

        return $this->json(['data' => ['retried' => true]]);
    }

    public function retryAll(Request $request): JsonResponse
    {
        // TCK-3071 — les tâches non sûres (`unsafe`, `unknown`) restent : `{retried, skipped_unsafe}`.
        $result = $this->service->retryAll();

        activity('Admin')
            ->causedBy($request->user())
            ->event('super_admin_job_bulk_retried')
            ->withProperties(['count' => $result['retried'], 'skipped_unsafe' => $result['skipped_unsafe']])
            ->log('Jobs échoués rejoués en lot');

        return $this->json(['data' => $result]);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $this->service->delete($id);

        activity('Admin')
            ->causedBy($request->user())
            ->event('super_admin_job_deleted')
            ->withProperties(['failed_job_id' => $id])
            ->log('Job échoué supprimé');

        return $this->json(['data' => ['deleted' => true]]);
    }
}
