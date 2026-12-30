<?php

namespace App\Services\Admin;

use App\Domain\Settings\EditableBusinessEnums;
use BackedEnum;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Les listes métier que la console montre, en lecture seule : leurs valeurs sont les cas de l'enum PHP (ADR-0007), jamais
 * une ligne `enum.<clé>.values` de `settings`. Celles qu'écrivait l'ancienne console restent en base, inertes (TCK-3444).
 */
class BusinessEnumService
{
    /**
     * @return array<int,array<string,mixed>>
     */
    public function all(): array
    {
        return collect(array_keys(EditableBusinessEnums::all()))
            ->map(fn (string $key) => $this->get($key))
            ->values()
            ->all();
    }

    /**
     * @param  bool  $withUsage  false pour la lecture publique (`/api/enums/{key}`, anonyme) : le
     *                           compte porte sur toute la table, brouillons et biens privés compris
     *                           (P28.02, TCK-844). La console super-admin le garde.
     * @return array<string,mixed>
     */
    public function get(string $key, bool $withUsage = true): array
    {
        $this->ensureEditable($key);
        $definition = EditableBusinessEnums::get($key);
        $values = collect($this->values($key));

        if ($withUsage) {
            // Single grouped COUNT for the whole enum instead of one query per
            // value (the previous N×values fan-out across large tables).
            $usageCounts = $this->usageCounts($key, $values->pluck('value')->all());
            $values = $values->map(fn (array $value) => [
                ...$value,
                'usage_count' => $usageCounts[$value['value']] ?? 0,
            ]);
        }

        return [
            'key' => $key,
            'name' => $definition['name'],
            'description' => $definition['description'],
            'values' => $values->values()->all(),
        ];
    }

    private function ensureEditable(string $key): void
    {
        if (! EditableBusinessEnums::has($key)) {
            throw ValidationException::withMessages(['key' => 'enum_not_editable']);
        }
    }

    /**
     * @return array<int,array{value:string,labels:array{fr:string,en:string,wo:string},is_active:bool,is_custom:bool}>
     */
    private function values(string $key): array
    {
        return array_map(static function (BackedEnum $case): array {
            $label = Str::headline(str_replace('_', ' ', $case->value));

            return [
                'value' => $case->value,
                'labels' => ['fr' => $label, 'en' => $label, 'wo' => $label],
                'is_active' => true,
                'is_custom' => false,
            ];
        }, EditableBusinessEnums::get($key)['source']::cases());
    }

    /**
     * Usage counts for many enum values in a single grouped query.
     *
     * @param  array<int,string>  $values
     * @return array<string,int> value => usage count
     */
    private function usageCounts(string $key, array $values): array
    {
        if ($values === []) {
            return [];
        }

        $usage = EditableBusinessEnums::get($key)['usage'];
        /** @var class-string<Model> $model */
        $model = $usage['model'];
        $column = $usage['column'];

        return $model::query()
            ->whereIn($column, $values)
            ->selectRaw("{$column} as enum_value, COUNT(*) as total")
            ->groupBy($column)
            ->pluck('total', 'enum_value')
            ->map(fn ($total) => (int) $total)
            ->toArray();
    }
}
