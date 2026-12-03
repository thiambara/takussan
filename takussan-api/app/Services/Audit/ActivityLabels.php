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
use App\Services\Privacy\PersonalDataAccessLogger;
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
                'family' => $this->family($log),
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
                'changes' => $this->changes($props),
                'properties' => $props,
            ];
        })->values()->all();
    }

    private function family(Activity $log): string
    {
        return match (true) {
            $log->log_name === PersonalDataAccessLogger::LOG_NAME => 'account_consultation',
            $log->subject_type === User::class, $log->log_name === PrivacyRequest::LOG_NAME => 'accounts',
            default => 'platform',
        };
    }

    private function label(object $model): ?string
    {
        return match (true) {
            $model instanceof User => $model->full_name !== '' ? $model->full_name : null,
            $model instanceof Agency => $model->name,
            $model instanceof Property => $model->title,
            $model instanceof Lease => $model->reference_number,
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
     * @param  array<string, mixed>  $properties
     * @return list<array{field: string, before: mixed, after: mixed}>
     */
    private function changes(array $properties): array
    {
        $after = is_array($properties['attributes'] ?? null) ? $properties['attributes'] : [];
        $before = is_array($properties['old'] ?? null) ? $properties['old'] : [];

        return collect(array_keys($after + $before))
            ->map(fn (string $field) => ['field' => $field, 'before' => $before[$field] ?? null, 'after' => $after[$field] ?? null])
            ->values()->all();
    }
}
