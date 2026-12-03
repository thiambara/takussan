<?php

namespace App\Services\Admin;

use App\Http\Resources\Bases\BaseResource;
use App\Models\DuplicateSuspicion;
use App\Models\Enums\ModerationReasonCode;
use App\Models\Enums\PropertyStatus;
use App\Models\Property;
use App\Models\PropertyReport;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Spatie\Activitylog\Models\Activity;

/**
 * TCK-3053 (audit 11 § 2, chantier B) — le catalogue des biens de la console : la CONFIANCE de chaque bien (verrou
 * plateforme, signalements et soupçons de doublon ouverts, à valider), son filtre, et l'historique d'une fiche.
 *
 * La confiance d'une page se lit dans LA requête de la page (deux sous-requêtes de compte aliasées), jamais une
 * requête par bien. Le filtre `trust` vit ici et non dans `Property::getAllowedQueryFilters()` : celui-ci sert aussi
 * `/api/properties`, où une agence n'a pas à trier ses biens par signalement reçu.
 */
final class PropertyCatalog
{
    public const TRUST_FILTERS = ['hold', 'reported', 'duplicate', 'pending_review'];

    public const OPEN_REPORTS = 'trust_open_reports';

    public const OPEN_DUPLICATES = 'trust_open_duplicates';

    /** Le nombre d'événements d'une fiche. */
    public const HISTORY_SIZE = 10;

    /** Restreint la requête de base au filtre « Confiance ». */
    public static function applyTrustFilter(Builder $query, ?string $trust): void
    {
        match ($trust) {
            'hold' => $query->whereNotNull('properties.platform_hold_at'),
            'reported' => $query->whereExists(fn ($q) => $q->selectRaw('1')->from('property_reports')
                ->whereColumn('property_reports.property_id', 'properties.id')->whereNull('property_reports.resolved_at')),
            'duplicate' => $query->whereExists(fn ($q) => $q->selectRaw('1')->from('duplicate_suspicions')
                ->whereColumn('duplicate_suspicions.property_id', 'properties.id')->whereNull('duplicate_suspicions.resolved_at')),
            'pending_review' => $query->where('properties.status', PropertyStatus::PendingReview->value),
            default => null,
        };
    }

    /**
     * Ajoute à la requête (après les champs épars de spatie, qui remplacent la sélection) les colonnes et les deux
     * comptes que la confiance lit : `platform_hold_at` n'est pas un champ demandable, et `status` peut ne pas l'être.
     */
    public static function selectTrust(Builder $query): void
    {
        if ($query->getQuery()->columns === null) {
            $query->select('properties.*');
        }

        $query->addSelect([
            'properties.platform_hold_at',
            'properties.status',
            self::OPEN_REPORTS => PropertyReport::query()->selectRaw('count(*)')
                ->whereColumn('property_reports.property_id', 'properties.id')->whereNull('resolved_at'),
            self::OPEN_DUPLICATES => DuplicateSuspicion::query()->selectRaw('count(*)')
                ->whereColumn('duplicate_suspicions.property_id', 'properties.id')->whereNull('resolved_at'),
        ]);
    }

    /**
     * La confiance d'un bien chargé par {@see selectTrust()} (ou relue ici pour une fiche).
     *
     * @return array{platform_hold_at: ?string, open_reports: int, open_duplicates: int, pending_review: bool}
     */
    public static function trustOf(Property $property): array
    {
        $attributes = $property->getAttributes();
        $reports = array_key_exists(self::OPEN_REPORTS, $attributes)
            ? (int) $attributes[self::OPEN_REPORTS]
            : PropertyReport::query()->where('property_id', $property->id)->whereNull('resolved_at')->count();
        $duplicates = array_key_exists(self::OPEN_DUPLICATES, $attributes)
            ? (int) $attributes[self::OPEN_DUPLICATES]
            : DuplicateSuspicion::query()->where('property_id', $property->id)->whereNull('resolved_at')->count();

        return [
            'platform_hold_at' => BaseResource::instantOnWire($property->platform_hold_at),
            'open_reports' => $reports,
            'open_duplicates' => $duplicates,
            'pending_review' => $property->status === PropertyStatus::PendingReview,
        ];
    }

    /**
     * Le verrou posé : quand, par qui, le motif codé (s'il en est un) et la précision libre.
     *
     * @return array{at: ?string, by: array{id: int, name: string}|null, reason_code: ?string, reason: ?string}|null
     */
    public static function holdOf(Property $property): ?array
    {
        if (! $property->isUnderPlatformHold()) {
            return null;
        }

        $stored = $property->platform_hold_reason;
        $code = $stored !== null && ModerationReasonCode::tryFrom($stored) !== null ? $stored : null;
        $free = $property->rejection_reason;
        $by = $property->platformHoldBy;

        return [
            'at' => BaseResource::instantOnWire($property->platform_hold_at),
            'by' => $by instanceof User ? ['id' => $by->id, 'name' => $by->nameWithoutContact()] : null,
            'reason_code' => $code,
            // La précision : le texte libre, quand il n'est pas le code recopié faute de texte.
            'reason' => $free !== null && $free !== '' && $free !== $code ? $free : ($code === null ? $stored : null),
        ];
    }

    /**
     * La clé du dossier de modération (TCK-3050) quand le bien a une source ouverte, sinon `null`.
     *
     * @param  array{open_reports: int, open_duplicates: int, pending_review: bool}  $trust
     */
    public static function moderationKeyOf(Property $property, array $trust): ?string
    {
        $open = $trust['open_reports'] > 0 || $trust['open_duplicates'] > 0 || $trust['pending_review'];

        return $open ? UnifiedModerationService::dossierKey('property', $property->id) : null;
    }

    /**
     * Les {@see HISTORY_SIZE} derniers événements du bien, codés : `created`, `published`, `unpublished`, `archived`,
     * `hidden`, `removed` (retrait par la plateforme, file ou catalogue), `approved`, `rejected`,
     * `report_received`, `report_dismissed`, `duplicate_dismissed`. Le journal du bien n'écrit pas tout (une
     * publication n'y entre que par le diff du modèle) ; un signalement reçu se lit sur sa ligne, pas au journal.
     *
     * @return list<array{event: string, at: string, causer: array{id: int, name: string}|null, reason_code?: ?string}>
     */
    public static function historyOf(Property $property): array
    {
        $activities = Activity::query()
            ->whereIn('subject_type', [$property->getMorphClass(), Property::class])
            ->where('subject_id', $property->id)
            ->latest('id')
            ->limit(50)
            ->with('causer')
            ->get();

        $events = $activities->map(fn (Activity $a) => self::eventOf($a))->filter()->values();

        $reports = PropertyReport::query()->where('property_id', $property->id)
            ->latest('id')->limit(self::HISTORY_SIZE)->with('reporter:id,first_name,last_name')->get()
            ->map(fn (PropertyReport $r) => [
                'event' => 'report_received',
                'at' => $r->created_at,
                'causer' => $r->reporter instanceof User ? ['id' => $r->reporter->id, 'name' => $r->reporter->nameWithoutContact()] : null,
                'reason_code' => $r->reason,
            ]);

        /** @var Collection<int, array{event: string, at: \DateTimeInterface, causer: array{id: int, name: string}|null}> $all */
        $all = $events->concat($reports)->sortByDesc(fn (array $e) => $e['at']->getTimestamp())->values();

        // Un même geste écrit souvent deux lignes (l'événement codé et le diff du modèle) : une seule reste.
        $seen = [];
        $unique = [];
        foreach ($all as $e) {
            $key = $e['event'].'@'.intdiv($e['at']->getTimestamp(), 5);
            if (isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            $e['at'] = BaseResource::instantOnWire($e['at']);
            $unique[] = $e;
            if (count($unique) === self::HISTORY_SIZE) {
                break;
            }
        }

        return $unique;
    }

    /** @return array{event: string, at: \DateTimeInterface, causer: array{id: int, name: string}|null, reason_code?: ?string}|null */
    private static function eventOf(Activity $a): ?array
    {
        $props = $a->properties?->toArray() ?? [];
        $decision = $props['decision'] ?? null;

        $event = match ($a->event) {
            'created' => 'created',
            'updated' => self::eventOfDiff($a),
            'property.archived_bulk' => 'archived',
            'property.approved' => 'approved',
            'property.rejected' => 'rejected',
            'property.withdrawn', 'property.report_resolved', 'property.duplicate_resolved', 'super_admin_moderation_decision' => match ($decision) {
                'hide' => 'hidden',
                'remove' => 'removed',
                'approve' => 'approved',
                'reject' => $a->event === 'property.duplicate_resolved' ? 'duplicate_dismissed' : 'report_dismissed',
                default => null,
            },
            default => null,
        };

        if ($event === null || $a->created_at === null) {
            return null;
        }

        $causer = $a->causer;

        return [
            'event' => $event,
            'at' => $a->created_at,
            'causer' => $causer instanceof User ? ['id' => $causer->id, 'name' => $causer->nameWithoutContact()] : null,
            'reason_code' => isset($props['reason_code']) && is_string($props['reason_code']) ? $props['reason_code'] : null,
        ];
    }

    /** Le diff du modèle (`attribute_changes`) ne dit qu'une publication, un retrait du public ou un archivage. */
    private static function eventOfDiff(Activity $a): ?string
    {
        $changes = $a->attribute_changes?->toArray() ?? [];
        $new = $changes['attributes'] ?? [];
        $old = $changes['old'] ?? [];

        if (($new['status'] ?? null) === PropertyStatus::Archived->value) {
            return 'archived';
        }
        if (array_key_exists('published_at', $new) && $new['published_at'] !== null && ($old['published_at'] ?? null) === null) {
            return 'published';
        }
        if (array_key_exists('published_at', $new) && $new['published_at'] === null && ($old['published_at'] ?? null) !== null) {
            return 'unpublished';
        }

        return null;
    }
}
