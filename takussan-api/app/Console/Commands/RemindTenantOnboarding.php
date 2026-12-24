<?php

namespace App\Console\Commands;

use App\Models\TenantOnboardingChecklist;
use App\Models\User;
use App\Notifications\AgentTenantInventoryReminderNotification;
use App\Notifications\TenantInventoryReminderNotification;
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Property\PrimaryPropertyContact;
use App\Support\Jobs\EchecsIsoles;
use Illuminate\Console\Command;
use Illuminate\Notifications\Notification as Avis;
use Illuminate\Support\Facades\Notification;

/**
 * TCK-266 — Cron horaire qui envoie un rappel J+7 EDL.
 *
 * Sélectionne les checklists encore ouvertes (`completed_at IS NULL`)
 * dont l'EDL d'entrée n'est toujours pas signé
 * (`inventory_completed_at IS NULL`) et créées il y a plus de 7 jours.
 *
 * Idempotence : la liste `reminders_sent` (JSON) est consultée puis
 * augmentée d'une entry `{type: 'inventory_d7', sent_at: ISO}` au moment
 * de l'envoi. Un second pass du cron sur la même checklist détecte
 * l'entrée et passe son tour. Pas besoin d'un index dédié car le filtre
 * `created_at` borne déjà la query aux baux signés depuis ≥ 7 j.
 *
 * TCK-3348 (P282.06) — chaque destinataire est servi à part, et la marque se pose dès qu'un envoi a
 * abouti : un agent en échec ne fait plus repartir le rappel du locataire toutes les heures. Si aucun
 * n'aboutit, elle reste libre et le passage suivant réessaie. Une liste en échec n'arrête pas les
 * suivantes ; la commande sort alors en échec.
 */
class RemindTenantOnboarding extends Command
{
    protected $signature = 'tenant-onboarding:remind';

    protected $description = 'Send J+7 reminder when the move-in inventory is still unsigned (idempotent).';

    public function handle(): int
    {
        $cutoff = now()->subDays(7);
        $sent = 0;
        $echecs = new EchecsIsoles;

        TenantOnboardingChecklist::query()
            ->whereNull('completed_at')
            ->whereNull('inventory_completed_at')
            ->where('created_at', '<', $cutoff)
            ->with(['lease.agency.primaryAdmin', 'lease.tenant.user'])
            ->chunkById(100, function ($checklists) use (&$sent, $echecs): void {
                foreach ($checklists as $checklist) {
                    $echecs->isoler(self::objet($checklist), function () use ($checklist, &$sent, $echecs): void {
                        if ($this->remind($checklist, $echecs)) {
                            $sent++;
                        }
                    });
                }
            });

        $this->info("Sent {$sent} tenant onboarding reminder(s), {$echecs->nombre()} failure(s).");

        return $echecs->nombre() > 0 ? self::FAILURE : self::SUCCESS;
    }

    /** @return bool vrai si au moins un destinataire a été servi, et la marque posée */
    private function remind(TenantOnboardingChecklist $checklist, EchecsIsoles $echecs): bool
    {
        $lease = $checklist->lease;
        if ($lease === null || $this->alreadyReminded($checklist)) {
            return false;
        }

        $tenantUser = $lease->tenant?->user;
        $abouti = $tenantUser !== null
            && $this->servir($checklist, $tenantUser, new TenantInventoryReminderNotification($lease), $echecs);

        // Pendant agent : primary admin de l'agence si pas
        // d'agent assigné explicite (pas de colonne dédiée à
        // ce jour ; on choisit le primary admin comme proxy
        // raisonnable et non bloquant).
        // TCK-2187 (P225.02) — s'il est joignable ; sinon les admins joignables de
        // l'agence. Le locataire reste écarté du rappel « agent ».
        foreach (AdminsDeLAgence::principalSinonDestinataires($lease->agency) as $agent) {
            if ($agent->id === $tenantUser?->id) {
                continue;
            }
            $abouti = $this->servir($checklist, $agent, new AgentTenantInventoryReminderNotification($lease), $echecs) || $abouti;
        }

        if (! $abouti) {
            return false;
        }

        // Append + persist le marqueur d'idempotence.
        $reminders = $checklist->reminders_sent ?? [];
        $reminders[] = [
            'type' => TenantOnboardingChecklist::REMINDER_INVENTORY_D7,
            'sent_at' => now()->toIso8601String(),
        ];
        $checklist->forceFill(['reminders_sent' => $reminders])->save();

        return true;
    }

    /**
     * Un envoi à un compte non joignable ne lève pas, mais rien n'est reçu (P239.01) : il ne vaut pas un
     * envoi abouti.
     */
    private function servir(TenantOnboardingChecklist $checklist, User $destinataire, Avis $avis, EchecsIsoles $echecs): bool
    {
        return $echecs->isoler(self::objet($checklist), fn () => Notification::send($destinataire, $avis))
            && PrimaryPropertyContact::joignable($destinataire);
    }

    /** @return array{tenant_onboarding_checklist_id: int} */
    private static function objet(TenantOnboardingChecklist $checklist): array
    {
        return ['tenant_onboarding_checklist_id' => $checklist->id];
    }

    /**
     * TCK-2368 (P238.01) — un rappel parti avant la dernière réouverture de l'EDL d'entrée
     * (`inventory_reopened`) ne compte plus : le rappel rejoue une fois par réouverture.
     */
    private function alreadyReminded(TenantOnboardingChecklist $checklist): bool
    {
        $reminded = false;
        foreach ($checklist->reminders_sent ?? [] as $entry) {
            $type = is_array($entry) ? ($entry['type'] ?? null) : null;
            if ($type === TenantOnboardingChecklist::REMINDER_INVENTORY_D7) {
                $reminded = true;
            } elseif ($type === TenantOnboardingChecklist::REMINDER_INVENTORY_REOPENED) {
                $reminded = false;
            }
        }

        return $reminded;
    }
}
