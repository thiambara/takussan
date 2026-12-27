<?php

namespace App\Services\Tenant;

use App\Models\Enums\LeaseType;
use App\Models\Lease;
use App\Models\TenantOnboardingChecklist;
use App\Services\Lease\RepriseDuBail;

/**
 * TCK-266 — Création + mutation de la checklist d'onboarding tenant.
 *
 * Unique entrée d'écriture : controllers, listeners et observers passent
 * tous par {@see self::create} (idempotent via `firstOrCreate`) et
 * {@see self::markItem} (idempotent via "skip if already set"). Toute
 * complétion d'un item *requis* qui ferme la checklist déclenche un
 * `tenant_checklist_completed` dans l'activity log — ce qui permet à la
 * console super-admin et aux KPIs de détecter la transition sans
 * ré-interroger la base.
 */
class TenantOnboardingService
{
    /**
     * Crée la checklist pour le bail si l'agence n'a pas désactivé le
     * workflow EDL via `Agency.settings.tenant_onboarding_enabled = false`.
     * Retourne `null` quand le flag est explicitement désactivé OU quand
     * le bail n'a pas de tenant lié à un user (rare — Customer sans
     * `user_id`).
     *
     * Idempotent : un second appel pour le même bail rend la ligne
     * existante (`firstOrCreate` sur la PK logique `lease_id`).
     *
     * TCK-2368 (P238.02) — `null` aussi pour un bail renouvelé (`renewed_from_lease_id`) : le
     * locataire est déjà dans les lieux, il n'a ni entrée, ni état des lieux d'entrée à signer. TCK-3766 (P324.09) — de même pour un bail repris
     * ({@see RepriseDuBail::dejaDansLesLieux()}).
     * TCK-3776 (P326.04, ADR-0151) — `null` de même pour une vente : l'acheteur n'est pas un locataire qui entre.
     */
    public function create(Lease $lease): ?TenantOnboardingChecklist
    {
        if ($lease->renewed_from_lease_id !== null || $lease->type === LeaseType::Sale || RepriseDuBail::dejaDansLesLieux($lease)) {
            return null;
        }

        $lease->loadMissing(['agency', 'tenant.user']);

        // Default = activé. TCK-970 — `false` comme `0` (que la règle `boolean` laisse écrire)
        // désactivent ; absent / null / true → on crée la checklist.
        if ($lease->agency?->setting('tenant_onboarding_enabled') === false) {
            return null;
        }

        $tenantUser = $lease->tenant?->user;
        if ($tenantUser === null) {
            // Pas de user account côté tenant — la checklist n'a personne
            // à qui s'adresser. L'event LeaseActivated reviendra si jamais
            // le customer claim son invitation plus tard, mais en pratique
            // la cohorte concernée est marginale.
            return null;
        }

        /** @var TenantOnboardingChecklist $checklist */
        $checklist = TenantOnboardingChecklist::firstOrCreate(
            ['lease_id' => $lease->id],
            ['user_id' => $tenantUser->id],
        );

        if ($checklist->wasRecentlyCreated) {
            activity()
                ->causedBy($tenantUser)
                ->performedOn($checklist)
                ->withProperties(['lease_id' => $lease->id])
                ->event('tenant_checklist_created')
                ->log('tenant_checklist_created');
        }

        return $checklist;
    }

    /**
     * Marque un item comme done. No-op si l'item est déjà set OU si la
     * checklist est déjà complétée (on ne ré-écrit pas un timestamp).
     *
     * Quand l'item posé déclenche la complétion finale (les deux items
     * requis présents et `completed_at` encore null), ferme la checklist
     * dans la même transaction et log un `tenant_checklist_completed` ;
     * sinon log un `tenant_checklist_item_completed` par item.
     */
    public function markItem(TenantOnboardingChecklist $checklist, string $item): TenantOnboardingChecklist
    {
        if (! in_array($item, TenantOnboardingChecklist::ITEMS, true)) {
            throw new \InvalidArgumentException("Unknown checklist item: {$item}");
        }

        $column = TenantOnboardingChecklist::columnForItem($item);

        if ($checklist->getAttribute($column) !== null) {
            // Idempotent — un second event "inventory.signed" ou un
            // double-tap UI ne ré-écrit pas le timestamp.
            return $checklist->fresh() ?? $checklist;
        }

        $checklist->forceFill([$column => now()])->save();

        $causer = $checklist->user;

        $justCompleted = false;
        if ($checklist->completed_at === null && $checklist->hasAllRequiredItems()) {
            $checklist->forceFill(['completed_at' => now()])->save();
            $justCompleted = true;
        }

        activity()
            ->causedBy($causer)
            ->performedOn($checklist)
            ->withProperties([
                'lease_id' => $checklist->lease_id,
                'item' => $item,
            ])
            ->event('tenant_checklist_item_completed')
            ->log('tenant_checklist_item_completed');

        if ($justCompleted) {
            activity()
                ->causedBy($causer)
                ->performedOn($checklist)
                ->withProperties(['lease_id' => $checklist->lease_id])
                ->event('tenant_checklist_completed')
                ->log('tenant_checklist_completed');
        }

        return $checklist->refresh();
    }

    /**
     * TCK-2368 (P238.01) — décoche un item : ce qui l'avait coché est revenu en arrière (un EDL
     * d'entrée contesté après sa signature). Un item requis rouvre la liste (`completed_at` à nul).
     * Pour l'EDL, une marque `inventory_reopened` s'ajoute à `reminders_sent` : le rappel J+7 ne
     * compte que les rappels partis après elle, et rejoue donc une fois. No-op si l'item n'est pas
     * coché.
     */
    public function reopenItem(TenantOnboardingChecklist $checklist, string $item): TenantOnboardingChecklist
    {
        $column = TenantOnboardingChecklist::columnForItem($item);

        if ($checklist->getAttribute($column) === null) {
            return $checklist;
        }

        $changes = [$column => null];
        if (in_array($item, TenantOnboardingChecklist::REQUIRED_FOR_COMPLETION, true)) {
            $changes['completed_at'] = null;
        }
        if ($item === TenantOnboardingChecklist::ITEM_INVENTORY_COMPLETED) {
            $changes['reminders_sent'] = [
                ...($checklist->reminders_sent ?? []),
                ['type' => TenantOnboardingChecklist::REMINDER_INVENTORY_REOPENED, 'sent_at' => now()->toIso8601String()],
            ];
        }

        $checklist->forceFill($changes)->save();

        activity()
            ->causedBy($checklist->user)
            ->performedOn($checklist)
            ->withProperties([
                'lease_id' => $checklist->lease_id,
                'item' => $item,
            ])
            ->event('tenant_checklist_item_reopened')
            ->log('tenant_checklist_item_reopened');

        return $checklist->refresh();
    }

    /**
     * Helper : marque un item sur la checklist d'un bail si elle existe.
     * No-op silencieux si la checklist n'a pas (encore) été créée — les
     * listeners s'en servent pour ne pas exploser sur les anciens baux
     * qui pré-existent à la migration TCK-266.
     */
    public function markItemForLease(Lease $lease, string $item): ?TenantOnboardingChecklist
    {
        $checklist = TenantOnboardingChecklist::query()
            ->where('lease_id', $lease->id)
            ->first();

        if ($checklist === null) {
            return null;
        }

        return $this->markItem($checklist, $item);
    }
}
