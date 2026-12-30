<?php

namespace App\Services\Settings;

use App\Domain\Settings\EditablePlatformSettings;
use App\Models\Agency;
use App\Models\Enums\SettingScope;
use App\Models\Setting;
use App\Models\User;
use App\Support\ScopedSetting;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3379 (P283.06) — les trois écritures d'une ligne de portée agence (`SettingController`), chacune avec
 * sa trace au journal de l'agence : `agency_setting_updated`, la clé, l'ancienne et la nouvelle valeur déballées,
 * sous la forme du réglage de plateforme (`PlatformSettingService`). `null` : pas de ligne avant (création) ou
 * après (suppression).
 *
 * L'autorisation, la règle de la valeur et sa forme canonique courent avant, dans les FormRequest.
 *
 * L'ancienne valeur se lit sous le verrou de la LIGNE, dans la transaction qui l'écrit. ⚠ Jamais sous celui de
 * l'agence : la ligne du journal en prend un `KEY SHARE`, et un `for update` ouvrirait un cycle avec tout écrivain
 * qui journalise (`takussan-api/CLAUDE.md`, l'ordre des verrous).
 */
final class AgencySettingWriter
{
    public const EVENT = 'agency_setting_updated';

    /**
     * Pose la valeur d'une clé pour l'agence : crée la ligne, ou modifie celle qui existe.
     *
     * @param  array{value: mixed}  $value  la forme canonique
     */
    public function put(string $key, ?int $agencyId, array $value, User $actor): Setting
    {
        $identity = ['key' => $key, 'scope' => SettingScope::Agency, 'scope_id' => $agencyId];

        return DB::transaction(function () use ($identity, $value, $actor): Setting {
            $setting = Setting::query()->where($identity)->lockForUpdate()->first()
                ?? Setting::query()->createOrFirst($identity, ['value' => $value, 'updated_by_id' => $actor->id]);

            if ($setting->wasRecentlyCreated) {
                $this->trace($setting, $actor, null, $this->unwrapped($setting));

                return $setting;
            }

            return $this->write($setting, $value, $actor);
        });
    }

    /** @param  array{value: mixed}  $value  la forme canonique */
    public function update(Setting $setting, array $value, User $actor): Setting
    {
        return DB::transaction(fn (): Setting => $this->write($setting, $value, $actor));
    }

    public function delete(Setting $setting, User $actor): void
    {
        DB::transaction(function () use ($setting, $actor): void {
            $locked = Setting::query()->lockForUpdate()->find($setting->id);
            // Une suppression simultanée l'a déjà retirée, et tracée.
            if ($locked === null) {
                return;
            }

            $old = $this->unwrapped($locked);
            $locked->delete();
            $this->trace($locked, $actor, $old, null);
        });
    }

    /** @param  array{value: mixed}  $value */
    private function write(Setting $setting, array $value, User $actor): Setting
    {
        $locked = Setting::query()->lockForUpdate()->findOrFail($setting->id);
        $old = $this->unwrapped($locked);
        $locked->update(['value' => $value, 'updated_by_id' => $actor->id]);
        $new = $this->unwrapped($locked);

        if (! self::sameValue((string) $locked->key, $old, $new)) {
            $this->trace($locked, $actor, $old, $new);
        }

        return $locked;
    }

    private function unwrapped(Setting $setting): mixed
    {
        return ScopedSetting::unwrap((string) $setting->key, $setting->value);
    }

    /**
     * La même valeur, au type du catalogue : `5` et `"5.00"`, `true` et `1`, mais jamais `null` (« aucun
     * plafond ») et `0`.
     */
    private static function sameValue(string $key, mixed $old, mixed $new): bool
    {
        if ($old === null || $new === null) {
            return $old === $new;
        }

        return match (EditablePlatformSettings::get($key)['type'] ?? null) {
            'boolean' => filter_var($old, FILTER_VALIDATE_BOOL) === filter_var($new, FILTER_VALIDATE_BOOL),
            'integer', 'decimal' => is_numeric($old) && is_numeric($new) ? (float) $old === (float) $new : $old === $new,
            'integer_list' => is_array($old) && is_array($new) && array_map(intval(...), $old) === array_map(intval(...), $new),
            default => $old === $new,
        };
    }

    private function trace(Setting $setting, User $actor, mixed $old, mixed $new): void
    {
        $agency = Agency::query()->withTrashed()->find($setting->scope_id);
        // Une ligne que la console pose sans agence, ou pour une agence qui n'existe pas : aucun journal où l'écrire.
        if ($agency === null) {
            return;
        }

        activity('Agency')
            ->causedBy($actor)
            ->performedOn($agency)
            ->withProperties(['key' => $setting->key, 'old_value' => $old, 'new_value' => $new])
            ->event(self::EVENT)
            ->log(self::EVENT);
    }
}
