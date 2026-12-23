<?php

namespace App\Services\Audit;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Agency;
use App\Models\DataExport;
use App\Models\FeatureFlag;
use App\Models\Lease;
use App\Models\MaintenanceWindow;
use App\Models\PlatformPayout;
use App\Models\PrivacyRequest;
use App\Models\Property;
use App\Models\Setting;
use App\Models\User;
use App\Support\Audit\PropertyRedactor;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Collection;
use Spatie\Activitylog\Models\Activity;

/**
 * TCK-3081 — le résolveur PAR LOT des lignes de journal que la console lit, au contrat de TCK-3077 (« Le contrat
 * des noms ») : `causer {id, name}`, `subject {type, id, label}`, `impersonator {id, name}`, `changes`. Une requête
 * par type d'auteur et d'objet, jamais une par ligne. Écrit ici parce que TCK-3077 ne l'est pas encore ; TCK-3077
 * l'étend (types d'objet, familles) sans changer sa sortie.
 *
 * Le `type` est une clé stable, jamais une classe PHP ; un objet supprimé rend `label: null` avec son type et son id.
 *
 * TCK-3077 — étendu au contrat de son ticket : `family` par {@see AuditFamilies} (une seule table, celle du filtre),
 * le bail nommé par son bien (le front écrit « Bail · <bien> »), et `changes` tiré AUSSI des formes `old_value` /
 * `new_value` (un réglage, `field` = sa clé) et `old_<champ>` / `new_<champ>` — toujours de la version EXPURGÉE, et
 * sans aucun champ dont le nom ou la valeur est sensible.
 */
class ActivityLabels
{
    /** @var array<class-string, string> */
    private const SUBJECT_TYPES = [
        User::class => 'user',
        Agency::class => 'agency',
        Property::class => 'property',
        Lease::class => 'lease',
        PrivacyRequest::class => 'privacy_request',
        DataExport::class => 'data_export',
        // TCK-3038 — les objets des « Dernières actions de l'équipe » de l'accueil (la période, le réglage, le drapeau,
        // la fenêtre de maintenance). Le libellé est une DONNÉE que le front met en mots (principe 5).
        PlatformPayout::class => 'payout_period',
        Setting::class => 'platform_setting',
        FeatureFlag::class => 'feature_flag',
        MaintenanceWindow::class => 'maintenance_window',
    ];

    /**
     * TCK-3077 — la classe d'une clé stable d'objet (`agency` → `App\\Models\\Agency`), pour `filter[subject_type]` ;
     * `null` pour une clé inconnue.
     *
     * @return class-string|null
     */
    public static function classOf(string $key): ?string
    {
        $class = array_search($key, self::SUBJECT_TYPES, true);

        return $class === false ? null : $class;
    }

    /**
     * @param  Collection<int, Activity>  $activities
     * @return list<array<string, mixed>>
     */
    public function resolve(Collection $activities): array
    {
        $userIds = $activities->where('causer_type', User::class)->pluck('causer_id')
            ->merge($activities->pluck('impersonator_id'))
            ->filter()->unique()->values();
        $users = User::withTrashed()->whereIn('id', $userIds)->get(['id', 'first_name', 'last_name'])->keyBy('id');

        $subjects = [];
        foreach ($activities->whereNotNull('subject_type')->groupBy('subject_type') as $type => $group) {
            if (! array_key_exists($type, self::SUBJECT_TYPES)) {
                continue;
            }
            $query = $type::query();
            if (in_array(SoftDeletes::class, class_uses_recursive($type), true)) {
                $query->withTrashed();
            }
            // TCK-3077 — le bail se nomme par son bien : chargé dans le même lot, jamais une requête par ligne.
            if ($type === Lease::class) {
                $query->with(['property' => fn ($q) => $q->withTrashed()->select(['id', 'title'])]);
            }
            $subjects[$type] = $query->whereIn((new $type)->getKeyName(), $group->pluck('subject_id')->unique()->values())->get()->keyBy('id');
        }

        return $activities->map(function (Activity $log) use ($users, $subjects): array {
            $causer = $log->causer_type === User::class ? $users->get($log->causer_id) : null;
            $operateur = $log->impersonator_id !== null ? $users->get($log->impersonator_id) : null;
            $model = $log->subject_type !== null ? ($subjects[$log->subject_type] ?? collect())->get($log->subject_id) : null;
            $properties = PropertyRedactor::redact($log->properties, $log->subject_type);
            $props = $properties instanceof Collection ? $properties->all() : (array) ($properties ?? []);

            return [
                'id' => $log->id,
                'event' => $log->event,
                'log_name' => $log->log_name,
                'family' => AuditFamilies::of($log->log_name, $log->event, $log->impersonator_id),
                'at' => BaseResource::instantOnWire($log->created_at),
                'causer' => $log->causer_id === null ? null : [
                    'id' => (int) $log->causer_id,
                    'name' => $causer?->full_name,
                ],
                'subject' => $log->subject_type === null ? null : [
                    'type' => self::SUBJECT_TYPES[$log->subject_type] ?? 'other',
                    'id' => (int) $log->subject_id,
                    'label' => $model === null ? null : $this->label($model),
                ],
                'impersonator' => $log->impersonator_id === null ? null : [
                    'id' => (int) $log->impersonator_id,
                    'name' => $operateur?->full_name,
                ],
                'changes' => $this->changes($props, $this->redactedAttributeChanges($log)),
                'properties' => $props,
            ];
        })->values()->all();
    }

    private function label(object $model): ?string
    {
        return match (true) {
            $model instanceof User => $model->full_name !== '' ? $model->full_name : null,
            $model instanceof Agency => $model->name,
            $model instanceof Property => $model->title,
            // TCK-3077 — le titre du bien (le front écrit « Bail · <bien> ») ; sa référence quand le bien manque.
            $model instanceof Lease => $model->property?->title ?? $model->reference_number,
            // Jamais le nom ni le contact du demandeur : le type et la date de réception, que le front traduit.
            $model instanceof PrivacyRequest => PrivacyRequestLabel::of($model),
            // TCK-3038 — le mois de la période (« 2026-10 »), le front écrit « Reversements · octobre 2026 ».
            $model instanceof PlatformPayout => $model->period_start?->format('Y-m'),
            $model instanceof Setting, $model instanceof FeatureFlag => $model->key,
            $model instanceof MaintenanceWindow => BaseResource::instantOnWire($model->starts_at),
            default => null,
        };
    }

    /**
     * `attribute_changes`, EXPURGÉ comme `properties`.
     *
     * @return array<string, mixed>
     */
    private function redactedAttributeChanges(Activity $log): array
    {
        $raw = $log->getAttribute('attribute_changes');
        if ($raw === null) {
            return [];
        }
        $redacted = PropertyRedactor::redact($raw, $log->subject_type);

        return $redacted instanceof Collection ? $redacted->all() : (array) $redacted;
    }

    /**
     * @param  array<string, mixed>  $properties
     * @param  array<string, mixed>  $attributeChanges
     * @return list<array{field: string, before: mixed, after: mixed}>
     */
    private function changes(array $properties, array $attributeChanges = []): array
    {
        $after = is_array($properties['attributes'] ?? null) ? $properties['attributes'] : [];
        $before = is_array($properties['old'] ?? null) ? $properties['old'] : [];
        // TCK-3077 — depuis activitylog v5, un événement de modèle écrit `old` / `attributes` sous `attribute_changes`
        // (TCK-1018) ; `properties` ne porte plus que ce qu'écrit `withProperties()`.
        if ($after === [] && $before === []) {
            $after = is_array($attributeChanges['attributes'] ?? null) ? $attributeChanges['attributes'] : [];
            $before = is_array($attributeChanges['old'] ?? null) ? $attributeChanges['old'] : [];
        }

        // TCK-3077 — un réglage (`PlatformSettingService`) : `{key, old_value, new_value}` ; le champ est la clé.
        if ($after === [] && $before === [] && (array_key_exists('old_value', $properties) || array_key_exists('new_value', $properties))) {
            $field = is_string($properties['key'] ?? null) ? $properties['key'] : 'value';
            $before = [$field => $properties['old_value'] ?? null];
            $after = [$field => $properties['new_value'] ?? null];
        }
        // TCK-3077 — `old_status` / `new_status` (suspension d'une agence…) : le champ est ce qui suit le préfixe.
        if ($after === [] && $before === []) {
            foreach ($properties as $key => $value) {
                if (is_string($key) && str_starts_with($key, 'old_') && array_key_exists('new_'.substr($key, 4), $properties)) {
                    $field = substr($key, 4);
                    $before[$field] = $value;
                    $after[$field] = $properties['new_'.$field];
                }
            }
        }

        return collect(array_keys($after + $before))
            // Jamais un champ sensible : ni par son nom (la clé d'un réglage n'est pas jugée par l'expurgation, qui
            // ne voit que `old_value`), ni par une valeur déjà expurgée.
            ->reject(fn (string|int $field) => PropertyRedactor::isSensitive((string) $field)
                || ($before[$field] ?? null) === PropertyRedactor::REDACTED
                || ($after[$field] ?? null) === PropertyRedactor::REDACTED)
            ->map(fn (string|int $field) => ['field' => (string) $field, 'before' => $before[$field] ?? null, 'after' => $after[$field] ?? null])
            ->values()->all();
    }
}
