<?php

namespace App\Http\Controllers\Api;

use App\Domain\Integrations\Providers\IntegrationProviderRegistry;
use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\IntegrationWebhookEndpointRequest;
use App\Http\Requests\Api\StoreIntegrationRequest;
use App\Http\Requests\Api\UpdateIntegrationRequest;
use App\Http\Resources\IntegrationResource;
use App\Models\Agency;
use App\Models\Integration;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class IntegrationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        $base = Integration::query();

        abort_unless($this->mayListIntegrations($user), 403);
        if (! $user->agitEnConsole()) {
            // TCK-587 — un admin actif est personnel : le prédicat unique (ADR-0031 §1).
            $base->where('agency_id', $user->staffAgencyId());
        }

        $paginator = Integration::buildQuery($base, $request)
            ->defaultSort('-created_at')
            ->paginate();

        return $this->paginated($paginator, IntegrationResource::collection($paginator)->toArray($request));
    }

    /**
     * TCK-602 (ADR-0051 §3) — les fournisseurs de PAIEMENT et les champs de leur schéma : le
     * formulaire de l'agence présente exactement ce que le pilote lit, et ce que `store` exige.
     * Même garde que la liste ; rien de secret (des noms de champs).
     */
    public function paymentProviders(Request $request, IntegrationProviderRegistry $registry): JsonResponse
    {
        // TCK-2260 (P116.07) — le prédicat de la liste, appelé et non plus recopié.
        abort_unless($this->mayListIntegrations($request->user()), 403);

        $providers = [];
        foreach ($registry->all() as $provider) {
            if ($provider->category() !== 'payments') {
                continue;
            }
            $providers[] = [
                'key' => $provider->key(),
                'label' => $provider->label(),
                'fields' => array_map(static fn (array $field): array => [
                    'name' => $field['name'],
                    'type' => $field['type'],
                    'secret' => (bool) $field['secret'],
                    'required' => (bool) $field['required'],
                ], $provider->schema()),
            ];
        }

        return $this->json(['data' => $providers]);
    }

    public function store(StoreIntegrationRequest $request): JsonResponse
    {
        $user = $request->user();

        $data = $request->validated();

        // TCK-606 (O-5) — la règle `integer` valide `"5"` sans le convertir : comparé tel quel à
        // l'entier de `$user->agency_id`, il refusait (403) l'admin légitime de l'agence 5.
        $agencyId = isset($data['agency_id']) ? (int) $data['agency_id'] : $user->agency_id;

        abort_code_unless(
            $user->agitEnConsole() || ($user->agency_id !== null && $user->agency_id === $agencyId && $user->can('configure', Agency::query()->find($agencyId))),
            403,
            'integration.other_agency_forbidden'
        );

        // TCK-640 — un couple (fournisseur, agence) n'a qu'une intégration vivante, celle de la plateforme
        // (`agency_id` nul) comprise : l'index `integrations_provider_agency_live_unique` le garantit, ce
        // contrôle le rend en 422 lisible plutôt qu'en 500. Il court APRÈS l'autorisation, pour ne pas
        // apprendre à un tiers qu'une agence a configuré tel fournisseur.
        //
        // TCK-1492 (P92.07) — le contrôle et la création courent sous un verrou, sinon deux envois
        // simultanés passaient tous deux le contrôle et le second heurtait l'index en 500. Le verrou
        // porte sur la ligne de l'agence ; une intégration de plateforme n'a pas de ligne mère, d'où
        // un verrou consultatif par fournisseur (`pg_advisory_xact_lock`, la voie de la cooptation plateforme).
        $integration = DB::transaction(function () use ($data, $agencyId): Integration {
            if ($agencyId === null) {
                DB::selectOne('select pg_advisory_xact_lock(?)', [crc32('integration_platform:'.$data['provider'])]);
            } else {
                Agency::query()->whereKey($agencyId)->lockForUpdate()->first();
            }

            if (Integration::query()
                ->where('provider', $data['provider'])
                ->when($agencyId === null, fn ($q) => $q->whereNull('agency_id'), fn ($q) => $q->where('agency_id', $agencyId))
                ->exists()) {
                throw ValidationException::withMessages([
                    'provider' => __('validation.unique', ['attribute' => 'provider']),
                ]);
            }

            // TCK-078: the Integration model casts `credentials` as
            // `encrypted:array`, so Eloquent already serialises + encrypts on
            // the way in. Calling json_encode here would double-encode and
            // store a JSON-encoded string instead of the structured payload.

            return Integration::create(array_merge($data, [
                'agency_id' => $agencyId,
                'is_active' => $data['is_active'] ?? true,
            ]));
        });

        return $this->json(['data' => IntegrationResource::make($integration)->resolve($request)], 201);
    }

    public function update(UpdateIntegrationRequest $request, Integration $integration): JsonResponse
    {
        // TCK-305 — l'autorisation court dans UpdateIntegrationRequest::authorize(), donc AVANT la
        // validation : un appel non autorisé ET mal formé doit rendre 403, pas 422.
        $user = $request->user();

        $data = $request->validated();

        // TCK-078: see store() — the model cast handles JSON + encryption,
        // writing the raw array keeps round-trips lossless.

        // TCK-110: PUT-style replacement for metadata. When the client
        // sends the `metadata` key (even as an empty object) it means
        // "replace the stored metadata entirely" — so clearing a single
        // field via the form actually wipes it server-side. When the
        // key is absent from the body, the stored metadata is left
        // untouched. `fill()` already gives us this behaviour for the
        // present-key-empty-object case (overwrites with `[]`); we
        // normalise `null` to `[]` so a payload of `metadata: null`
        // also clears.
        if ($request->has('metadata') && ! isset($data['metadata'])) {
            $data['metadata'] = [];
        }

        // TCK-602 — les identifiants envoyés recouvrent les enregistrés, comme dans la console
        // (`IntegrationService::update`) : un formulaire qui ne renvoie pas un secret masqué ne
        // l'efface plus.
        if (array_key_exists('credentials', $data)) {
            $data['credentials'] = $request->mergedCredentials();
        }

        $integration->fill($data)->save();

        return $this->json(['data' => IntegrationResource::make($integration->refresh())->resolve($request)]);
    }

    /**
     * TCK-293 (ADR-0046 §7) — l'URL de webhook de l'intégration, à coller chez Wave (Orange Money
     * la reçoit à chaque paiement). Elle ne passe par aucune ressource ni `fields[]` : le jeton ne
     * sort que d'ici, pour qui peut modifier l'intégration.
     */
    public function webhookEndpoint(IntegrationWebhookEndpointRequest $request, Integration $integration): JsonResponse
    {
        abort_code_unless($integration->isPaymentIntegration(), 422, 'integration.not_payment');

        return $this->json(['data' => $this->webhookEndpointPayload($integration)]);
    }

    /**
     * TCK-293 (ADR-0046 §7) — un jeton neuf ; l'ancien ne résout plus rien dès cette écriture.
     * Journalisé sans le jeton.
     */
    public function rotateWebhookEndpoint(IntegrationWebhookEndpointRequest $request, Integration $integration): JsonResponse
    {
        abort_code_unless($integration->isPaymentIntegration(), 422, 'integration.not_payment');

        $integration->rotateWebhookToken();

        activity('Integration')
            ->causedBy($request->user())
            ->performedOn($integration)
            ->withProperties(['provider' => $integration->provider, 'agency_id' => $integration->agency_id])
            ->event('webhook_token_rotated')
            ->log('integration.webhook_token_rotated');

        return $this->json(['data' => $this->webhookEndpointPayload($integration)]);
    }

    /**
     * TCK-2024 (P116.02) — `AgencyPolicy::configure` : l'admin ET `agency.update`, sur l'agence du
     * profil actif ; le super-admin voit tout. Lu par `index` et `paymentProviders` (TCK-2260).
     */
    private function mayListIntegrations(User $user): bool
    {
        return $user->agitEnConsole()
            || ($user->agency_id !== null && $user->can('configure', Agency::query()->find($user->agency_id)));
    }

    /** @return array{integration_id: int, provider: string, url: ?string} */
    private function webhookEndpointPayload(Integration $integration): array
    {
        return [
            'integration_id' => (int) $integration->id,
            'provider' => (string) $integration->provider,
            'url' => $integration->webhookUrl(),
        ];
    }

    public function destroy(Request $request, Integration $integration): JsonResponse
    {
        $user = $request->user();

        abort_unless(
            $user->agitEnConsole() || ($user->agency_id !== null && $user->agency_id === $integration->agency_id && $user->isAgencyAdminAt((int) $integration->agency_id) && $user->can('configure', $integration->agency)),
            403
        );

        $integration->delete();

        return $this->json(null, 204);
    }

    /**
     * Lightweight connectivity check for a configured integration — TCK-068.
     *
     * The current iteration is intentionally minimal: we verify that the
     * integration is active and that credentials are present/non-empty,
     * and surface a provider-aware message. Real provider-specific checks
     * (Wave, Stripe, Orange Money…) belong in a dedicated Vague P2 ticket.
     */
    public function test(Request $request, Integration $integration): JsonResponse
    {
        $user = $request->user();

        abort_unless(
            $user->agitEnConsole() || ($user->agency_id !== null && $user->agency_id === $integration->agency_id && $user->isAgencyAdminAt((int) $integration->agency_id) && $user->can('configure', $integration->agency)),
            403
        );

        if (! $integration->is_active) {
            return $this->json([
                'data' => [
                    'ok' => false,
                    'message' => __('messages.integration_inactive'),
                ],
            ]);
        }

        // `credentials` lives behind an `encrypted:array` cast, but legacy
        // controllers also sometimes write a pre-encoded JSON string, so
        // normalise both shapes before deciding the integration is empty.
        $credentials = $integration->credentials ?? [];
        if (is_string($credentials)) {
            $decoded = json_decode($credentials, true);
            $credentials = is_array($decoded) ? $decoded : [];
        }
        if (! is_array($credentials) || count($credentials) === 0) {
            return $this->json([
                'data' => [
                    'ok' => false,
                    'message' => __('messages.integration_missing_credentials'),
                ],
            ]);
        }

        $integration->forceFill(['last_used_at' => now()])->save();

        return $this->json([
            'data' => [
                'ok' => true,
                'message' => __('messages.integration_test_ok', ['provider' => $integration->provider]),
                'last_used_at' => $this->instant($integration->last_used_at),
            ],
        ]);
    }
}
