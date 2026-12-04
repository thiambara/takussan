<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\StoreDataExportRequest;
use App\Http\Resources\DataExportResource;
use App\Jobs\Privacy\ProcessDataExport;
use App\Models\DataExport;
use App\Models\Enums\DataExportStatus;
use App\Models\Enums\PrivacyRequestType;
use App\Models\PrivacyRequest;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class DataExportController extends Controller
{
    public function store(StoreDataExportRequest $request, User $user): JsonResponse
    {
        $demandeId = $request->validated('privacy_request_id');

        $export = DB::transaction(function () use ($request, $user, $demandeId): DataExport {
            // TCK-3081 — la demande liée : OUVERTE, du MÊME compte, d'accès ou de portabilité ; relue sous verrou.
            $demande = null;
            if ($demandeId !== null) {
                $demande = PrivacyRequest::query()->whereKey((int) $demandeId)->lockForUpdate()->first();
                abort_code_if(
                    $demande === null
                        || ! $demande->status->isOpen()
                        || (int) $demande->user_id !== (int) $user->id
                        || ! in_array($demande->type, [PrivacyRequestType::Access, PrivacyRequestType::Portability], true),
                    422,
                    'privacy_request.not_linkable',
                );
            }

            $export = DataExport::query()->create([
                'user_id' => $user->id,
                'requested_by' => $request->user()->id,
                'reason' => $request->validated('reason'),
                'status' => DataExportStatus::Queued,
                'requested_at' => now(),
            ]);

            // Liée, la demande est répondue par l'export quand il est prêt (`PrivacyRegistryObserver::dataExportUpdated`).
            $demande?->forceFill(['data_export_id' => $export->id])->save();

            activity('Admin')
                ->causedBy($request->user())
                ->performedOn($export)
                ->withProperties(array_filter([
                    'target_user_id' => $user->id,
                    'reason' => $export->reason,
                    'privacy_request_id' => $demande?->id,
                ], fn ($v) => $v !== null))
                ->event('super_admin_data_export_requested')
                ->log('Export RGPD demandé par un super-admin');

            return $export;
        });

        ProcessDataExport::dispatch($export->id);

        return $this->json(['data' => DataExportResource::make($export->refresh())->resolve()], 202);
    }
}
