<?php

namespace App\Services\Admin;

use App\Domain\Integrations\Providers\IntegrationProviderRegistry;
use App\Events\IntegrationConfigChanged;
use App\Http\Resources\Bases\BaseResource;
use App\Models\Address;
use App\Models\Agency;
use App\Models\Integration;
use App\Models\IntegrationWebhookLog;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class IntegrationService
{
    public function __construct(private readonly IntegrationProviderRegistry $providers) {}

    /** TCK-3076 — les états qu'un filtre peut demander : ceux que `payload()` rend sous `status`. */
    public const STATUSES = ['healthy', 'failed', 'disabled', 'unknown', IntegrationProviderRegistry::RETIRED_STATUS];

    /** TCK-3076 — les environnements lus dans `metadata.environment` ; toute autre valeur se rend `null`. */
    private const ENVIRONMENTS = ['sandbox', 'production'];

    /**
     * TCK-3076 (audit 13 § 9, décision 8a) — la table des intégrations, agence nommée : filtrée par agence,
     * fournisseur et état, en échec d'abord, puis par agence et fournisseur. Non paginée (quelques comptes par
     * agence). `meta.failing` compte les intégrations en échec de TOUTE la plateforme, filtres ignorés : il porte le
     * signe ⚠ de l'onglet, qui ne doit pas disparaître parce qu'une agence est choisie.
     *
     * @param  array{agency_id?:int|null,provider?:string|null,status?:string|null}  $filters
     * @return array{data:array<int,array<string,mixed>>,meta:array{total:int,failing:int}}
     */
    public function all(array $filters = []): array
    {
        $rows = Integration::query()
            // Une agence supprimée en douceur reste NOMMÉE : sans elle, la ligne passerait pour une intégration de la plateforme.
            ->with(['agency' => fn ($q) => $q->withTrashed()->select(['id', 'name'])->addSelect([
                // La ville de l'adresse principale (la première), comme la liste des agences (TCK-3080).
                'city' => Address::query()
                    ->select('addresses.city')
                    ->where('addresses.addressable_type', (new Agency)->getMorphClass())
                    ->whereColumn('addresses.addressable_id', 'agencies.id')
                    ->orderBy('addresses.id')
                    ->limit(1),
            ])])
            ->orderBy('provider')
            ->orderBy('id')
            ->get()
            ->map(fn (Integration $integration) => $this->payload($integration));

        $failing = $rows->where('status', 'failed')->count();

        $filtered = $rows
            ->when(isset($filters['agency_id']), fn ($c) => $c->where('agency_id', (int) $filters['agency_id']))
            ->when(isset($filters['provider']), fn ($c) => $c->where('provider', $filters['provider']))
            ->when(isset($filters['status']), fn ($c) => $c->where('status', $filters['status']))
            ->sortBy([
                fn (array $a, array $b) => ($b['status'] === 'failed') <=> ($a['status'] === 'failed'),
                fn (array $a, array $b) => strcmp(mb_strtolower($a['agency']['name'] ?? ''), mb_strtolower($b['agency']['name'] ?? '')),
                fn (array $a, array $b) => strcmp($a['label'], $b['label']),
            ])
            ->values();

        return ['data' => $filtered->all(), 'meta' => ['total' => $filtered->count(), 'failing' => $failing]];
    }

    /**
     * @return array<string,mixed>
     */
    public function show(Integration $integration): array
    {
        // TCK-3076 — la même forme que la table : les identifiants par schéma, plus la carte des clés stockées.
        return $this->payload($integration->loadMissing(['agency' => fn ($q) => $q->withTrashed()->select(['id', 'name'])]));
    }

    /**
     * @return array<string,mixed>
     */
    public function schema(Integration $integration): array
    {
        $provider = $this->providers->get($integration->provider);

        return [
            'provider' => $provider->key(),
            'label' => $provider->label(),
            'category' => $provider->category(),
            'fields' => $provider->schema(),
        ];
    }

    /**
     * @param  array<string,mixed>  $payload
     */
    public function update(Integration $integration, array $payload, User $actor): array
    {
        $retired = ! $this->providers->has($integration->provider);
        if (array_key_exists('credentials', $payload)) {
            $this->providers->refuseIfRetired($integration->provider);
        }

        $provider = $this->providers->get($integration->provider);
        $credentials = array_key_exists('credentials', $payload)
            ? array_replace($integration->credentials ?? [], $payload['credentials'])
            : ($integration->credentials ?? []);
        // TCK-3450 — une ligne sans fournisseur n'a plus de schéma à satisfaire : elle doit pouvoir se couper.
        $errors = $retired ? [] : $provider->validate($credentials);
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        $changedFields = $this->changedCredentialFields($integration->credentials ?? [], $credentials);
        $oldActive = $integration->is_active;
        $oldMetadataKeys = array_keys($integration->metadata ?? []);

        DB::transaction(function () use ($integration, $payload, $credentials, $actor, $changedFields, $oldActive, $oldMetadataKeys, $provider): void {
            $integration->fill([
                'credentials' => $credentials,
                'is_active' => $payload['is_active'] ?? $integration->is_active,
                'metadata' => array_key_exists('metadata', $payload) ? ($payload['metadata'] ?? []) : $integration->metadata,
            ])->save();

            $diff = [
                'credential_fields_changed' => $changedFields,
                'is_active_changed' => $oldActive !== $integration->is_active,
                'metadata_keys_before' => $oldMetadataKeys,
                'metadata_keys_after' => array_keys($integration->metadata ?? []),
            ];

            activity('Admin')
                ->causedBy($actor)
                ->performedOn($integration)
                ->withProperties($diff)
                ->event('super_admin_integration_updated')
                ->log('Intégration tierce modifiée');

            if ($provider->category() === 'payments' && ($changedFields !== [] || $oldActive !== $integration->is_active)) {
                IntegrationConfigChanged::dispatch($integration->refresh(), $changedFields);
            }
        });

        return $this->show($integration->refresh());
    }

    /**
     * @return array{success:bool,latency_ms:int,error:?string}
     */
    public function test(Integration $integration, User $actor): array
    {
        $this->providers->refuseIfRetired($integration->provider);

        $started = microtime(true);
        $result = $this->providers->get($integration->provider)->test($integration);
        $latency = max(1, (int) round((microtime(true) - $started) * 1000));
        $status = $result['success'] ? 'healthy' : 'failed';
        $integration->forceFill([
            'last_health_check_at' => now(),
            'health_status' => $status,
        ])->save();

        activity('Admin')
            ->causedBy($actor)
            ->performedOn($integration)
            ->withProperties(['provider' => $integration->provider, 'success' => $result['success'], 'latency_ms' => $latency])
            ->event('super_admin_integration_tested')
            ->log('Test intégration tierce');

        return ['success' => $result['success'], 'latency_ms' => $latency, 'error' => $result['error'] ?? null];
    }

    /**
     * TCK-602 (ADR-0051 §6) — la piste d'une intégration lit le journal ; elle ne purge plus rien
     * (la rétention est l'affaire de `webhooks:prune`, au scheduler). Jamais `body` ni `headers`.
     */
    public function webhooks(Integration $integration): LengthAwarePaginator
    {
        return IntegrationWebhookLog::query()
            ->where('integration_id', $integration->id)
            ->latest()
            ->latest('id')
            ->paginate(20);
    }

    /**
     * @return array<string,mixed>
     */
    private function payload(Integration $integration): array
    {
        $provider = $this->providers->get($integration->provider);
        $environment = $integration->metadata['environment'] ?? null;
        $agency = $integration->relationLoaded('agency') ? $integration->agency : null;

        return [
            'id' => $integration->id,
            'provider' => $integration->provider,
            'label' => $provider->label(),
            'category' => $provider->category(),
            'critical' => $provider->critical(),
            'agency_id' => $integration->agency_id,
            // TCK-3076 — l'agence NOMMÉE (nulle pour une intégration de la plateforme).
            'agency' => $agency ? [
                'id' => (int) $agency->id,
                'name' => (string) $agency->name,
                'city' => $agency->getAttribute('city') ?: null,
            ] : null,
            // TCK-3076 — lu dans `metadata.environment`, borné : une autre valeur se rend `null` (« non renseigné »).
            'environment' => in_array($environment, self::ENVIRONMENTS, true) ? $environment : null,
            'is_active' => $integration->is_active,
            // TCK-3450 — un fournisseur retiré l'emporte sur tout, `is_active` se lit à côté.
            'status' => match (true) {
                ! $this->providers->has($integration->provider) => IntegrationProviderRegistry::RETIRED_STATUS,
                $integration->is_active => $integration->health_status,
                default => 'disabled',
            },
            // TCK-3076 — PAS de `last_payment_at` : une facture (`invoices`) n'a aucune date d'encaissement, le dernier
            // paiement d'une intégration ne se mesure donc pas. La date rendue reste `last_used_at` (dernier paiement
            // lancé, ou dernier test réussi depuis l'agence), sous son nom : « Dernière utilisation ».
            'last_used_at' => BaseResource::instantOnWire($integration->last_used_at),
            'last_health_check_at' => BaseResource::instantOnWire($integration->last_health_check_at),
            'metadata' => $integration->metadata ?? [],
            'masked_credentials' => $this->maskedCredentials($integration, $provider->schema()),
        ];
    }

    /** TCK-3076 — sous cette longueur, même quatre caractères en diraient trop : la valeur se rend sans fin. */
    private const MASK_TAIL_MIN_LENGTH = 12;

    /**
     * TCK-3076 — les identifiants SOUS LES CHAMPS DU SCHÉMA, dans son ordre (les noms du formulaire « Remplacer des
     * identifiants ») ; un champ absent rend `masked: null` (« non renseigné ») ; une clé stockée hors schéma n'est
     * jamais rendue. Une valeur n'est jamais rendue entière : `••••` et ses quatre derniers caractères au-delà de
     * douze, `••••` seul en deçà.
     *
     * @param  list<array{name:string,label:string,type:string,secret:bool,required:bool}>  $schema
     * @return list<array{field:string,label:string,secret:bool,masked:?string}>
     */
    private function maskedCredentials(Integration $integration, array $schema): array
    {
        $stored = is_array($integration->credentials) ? $integration->credentials : [];

        return array_map(function (array $field) use ($stored): array {
            $value = $stored[$field['name']] ?? null;
            $text = is_scalar($value) ? trim((string) $value) : '';
            $masked = $text === '' ? null : (mb_strlen($text) >= self::MASK_TAIL_MIN_LENGTH ? '••••'.mb_substr($text, -4) : '••••');

            return ['field' => $field['name'], 'label' => $field['label'], 'secret' => (bool) $field['secret'], 'masked' => $masked];
        }, $schema);
    }

    /**
     * @param  array<string,mixed>  $before
     * @param  array<string,mixed>  $after
     * @return array<int,string>
     */
    private function changedCredentialFields(array $before, array $after): array
    {
        return collect(array_unique([...array_keys($before), ...array_keys($after)]))
            ->filter(fn (string $key) => ($before[$key] ?? null) !== ($after[$key] ?? null))
            ->values()
            ->all();
    }
}
