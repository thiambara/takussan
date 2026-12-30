'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { CalendarClock } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { useUpdateMaintenanceRequest } from '@/lib/queries/maintenance';
import { cn } from '@/lib/utils';
import type { MaintenanceRequest } from '@/types/maintenance';

/**
 * TCK-4052 (P354.01, ADR-0118) — en tête de la fiche de l'agence, du bailleur et du prestataire : les créneaux que le
 * locataire propose, son mot, et « Fixer ce créneau » sur chacun de ceux à venir, à qui peut poser l'heure
 * (`abilities.can_set_schedule` ; un prestataire qui n'a pas accepté lit sans bouton). Le créneau posé clôt la demande :
 * la fiche relue ne la porte plus. Le locataire, lui, la lit sur sa carte (`GestesDeLaDemandeEnCours`).
 */
export function LeLocatairePropose({ request, className }: { readonly request: MaintenanceRequest; readonly className?: string }) {
  const t = useTranslations('maintenance.intervention.tenantSlots');
  const f = useFormatteurs();
  const { user } = useAuth();
  const messageErreur = useMessageErreurApi();
  const poser = useUpdateMaintenanceRequest(request.id);
  const [maintenant] = useState(() => Date.now());
  const demande = request.pending_reschedule_request ?? null;
  const peutFixer = request.abilities?.can_set_schedule === true;
  if (!demande || (!peutFixer && user !== null && user.id === request.requester_id)) return null;

  return (
    <section data-slot="le-locataire-propose" className={cn('rounded-xl border border-primary/20 bg-primary/5 p-4 sm:p-5', className)}>
      <h2 className="flex items-center gap-2 font-display text-base font-semibold text-foreground">
        <CalendarClock className="size-4 flex-none" strokeWidth={1.75} aria-hidden="true" />
        {t('title')}
      </h2>
      {demande.note ? <p className="mt-1 max-w-prose text-sm whitespace-pre-wrap">{t('note', { note: demande.note })}</p> : null}
      <ul className="mt-3 space-y-2">
        {demande.proposed_slots.map((creneau) => {
          const date = f.dateTime(creneau, { dateStyle: 'full', timeStyle: 'short' });
          const passe = new Date(creneau).getTime() <= maintenant;
          return (
            <li key={creneau} className="flex flex-wrap items-center justify-between gap-2">
              <span className={cn('text-sm font-medium first-letter:uppercase', passe && 'text-muted-foreground')}>
                {passe ? t('past', { date }) : date}
              </span>
              {peutFixer && !passe ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 sm:h-9"
                  aria-label={t('pickFor', { date })}
                  disabled={poser.isPending}
                  onClick={() => poser.mutate({ scheduled_at: creneau })}
                >
                  {t('pick')}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {poser.error ? (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {messageErreur(poser.error, t('failed'))}
        </p>
      ) : null}
    </section>
  );
}
