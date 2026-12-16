<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\StoreSettingRequest;
use App\Http\Requests\Api\UpdateSettingRequest;
use App\Http\Resources\SettingResource;
use App\Models\Agency;
use App\Models\Enums\SettingScope;
use App\Models\Setting;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SettingController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        $base = Setting::query();

        // TCK-965 (P47.05) — hors super-admin, la liste est à l'admin de l'agence, et ne rend que
        // les lignes de son agence : jamais les lignes `global`, dont les publiques passent par
        // `GET /api/settings/public`.
        if (! $user->agitEnConsole()) {
            // TCK-2024 (P116.02) — `AgencyPolicy::configure` : l'admin ET `agency.update`.
            abort_unless($user->agency_id !== null && $user->can('configure', Agency::query()->find($user->agency_id)), 403);
            $base->where('scope', SettingScope::Agency)
                ->where('scope_id', $user->agency_id);
        }

        $paginator = Setting::buildQuery($base, $request)
            ->defaultSort('-created_at')
            ->paginate();

        return $this->paginated($paginator, SettingResource::collection($paginator)->toArray($request));
    }

    public function store(StoreSettingRequest $request): JsonResponse
    {
        $data = $request->validated();

        $user = $request->user();

        // TCK-964 (P47.04) — l'autorisation (portée globale au super-admin, portée agence à l'admin
        // de l'agence visée) court dans `StoreSettingRequest::authorize()`, avant la validation.
        if ($data['scope'] === SettingScope::Global->value) {
            // TCK-651 (ADR-0065) — une clé globale que le code lit s'écrit par son catalogue, et
            // seulement par lui ; toute autre n'a pas de lecteur. La route brute ne fait que l'agence.
            abort_code(422, 'setting.global_not_writable');
        }
        $data['scope_id'] = $data['scope_id'] ?? $user->agency_id;

        $setting = Setting::updateOrCreate(
            [
                'key' => $data['key'],
                'scope' => $data['scope'],
                'scope_id' => $data['scope_id'] ?? null,
            ],
            [
                // TCK-1999 (P181.04) — la forme canonique : la valeur jugée, sans les clés reçues autour.
                'value' => StoreSettingRequest::formeCanonique($data['key'], $data['value']),
                'updated_by_id' => $user->id,
            ]
        );

        return $this->json(['data' => SettingResource::make($setting)->resolve($request)], $setting->wasRecentlyCreated ? 201 : 200);
    }

    public function update(UpdateSettingRequest $request, Setting $setting): JsonResponse
    {
        // TCK-305 — les deux branches d'autorisation (portée globale vs portée agence) courent
        // dans UpdateSettingRequest::authorize(), donc AVANT la validation.
        $user = $request->user();
        $data = $request->validated();

        // TCK-1999 (P181.04) — la ligne (d'agence : la portée globale a rendu 422) sous sa forme
        // canonique.
        $setting->update([
            'value' => UpdateSettingRequest::formeCanonique((string) $setting->key, $data['value']),
            'updated_by_id' => $user->id,
        ]);

        return $this->json(['data' => SettingResource::make($setting->refresh())->resolve($request)]);
    }

    public function destroy(Request $request, Setting $setting): JsonResponse
    {
        $user = $request->user();

        if ($setting->scope === SettingScope::Global) {
            abort_unless($user->agitEnConsole(), 403);
        } else {
            abort_unless(
                $user->agitEnConsole() || ($user->agency_id !== null && $user->agency_id === $setting->scope_id && $user->can('configure', Agency::query()->find($setting->scope_id))),
                403
            );
        }

        // TCK-600 — supprimer une ligne de catalogue la remettait à son défaut sans règle ni trace ;
        // TCK-651 (ADR-0065) — aucune ligne globale ne s'efface plus d'ici.
        abort_code_if($setting->scope === SettingScope::Global, 422, 'setting.global_not_writable');

        $setting->delete();

        return $this->json(null, 204);
    }
}
