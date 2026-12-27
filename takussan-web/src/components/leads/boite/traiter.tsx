'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Undo2 } from 'lucide-react';

import { ActionDuToast, useToast } from '@/components/ui/toast';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';
import { type ContactLead, useHandleLead, useUnhandleLead } from '@/lib/queries/contact-leads';

/** Le temps laissé pour « Annuler » (maquette `app-demandes` a-3). */
export const DELAI_D_ANNULATION_MS = 6000;

/**
 * TCK-2885 — marquer une demande traitée, avec « Annuler » sur le toast pendant 6 s (`POST
 * …/unhandle`, TCK-2884). Vit au niveau de la BOÎTE, pas de la demande ouverte : celle-ci se démonte
 * dès que la liste se relit (ou que T passe à la suivante), le toast et sa mutation doivent lui
 * survivre. `onAnnulee` est relu au moment du clic (une référence), jamais figé au traitement.
 */
export function useTraiterLaDemande({ onTraitee, onAnnulee }: { onTraitee?: (lead: ContactLead) => void; onAnnulee?: (lead: ContactLead) => void } = {}) {
  const t = useTranslations('contactLeads');
  const toast = useToast();
  const { user } = useAuth();
  const handle = useHandleLead();
  const unhandle = useUnhandleLead();
  const rappels = useRef({ onTraitee, onAnnulee });
  useEffect(() => {
    rappels.current = { onTraitee, onAnnulee };
  });

  /**
   * TCK-4096 (P396.01) — « Annuler » de ce toast est la seule voie vers `unhandle` : un échec reste affiché et le porte de
   * nouveau. Déjà remise à traiter (422), par une réponse perdue ou un collègue : c'est ce qu'on voulait.
   */
  function boutonAnnuler(lead: ContactLead): (toastId: string) => ReactNode {
    let essais = 0;
    const annuler = async (toastId: string) => {
      toast.close(toastId);
      try {
        await unhandle.mutateAsync({ id: lead.id }).catch((err: unknown) => {
          if (!(err instanceof ApiError && err.codeMetier === 'lead.not_handled')) throw err;
        });
        rappels.current.onAnnulee?.(lead);
      } catch {
        essais += 1;
        // Un `id` par essai : celui qu'on vient de fermer porterait le même texte.
        const id = `annuler-le-traitement:${lead.id}:${essais}`;
        toast.add({ id, title: t('toasts.error'), type: 'error', data: { action: bouton(id) } });
      }
    };
    const bouton = (toastId: string) => (
      <ActionDuToast onClick={() => void annuler(toastId)}>
        <Undo2 strokeWidth={1.75} aria-hidden="true" />
        {t('toasts.undo')}
      </ActionDuToast>
    );
    return bouton;
  }

  /** `court` : « Demande traitée. » (la barre du retour), sinon « Demande marquée traitée. ». */
  async function traiter(lead: ContactLead, { court = false }: { court?: boolean } = {}): Promise<boolean> {
    let traiteePar: number | null | undefined;
    try {
      traiteePar = (await handle.mutateAsync({ id: lead.id })).data?.handled_by_id;
    } catch {
      toast.add({ title: t('toasts.error'), type: 'error' });
      return false;
    }
    if (traiteePar != null && user && traiteePar !== user.id) {
      // P396.02 — un collègue l'avait traitée avant : son geste ne se défait pas d'ici.
      toast.add({ title: t('toasts.handledByColleague'), type: 'info' });
    } else {
      const id = `demande-traitee:${lead.id}:${Date.now()}`;
      toast.add({
        id,
        title: t(court ? 'toasts.handledShort' : 'toasts.handled'),
        type: 'success',
        timeout: DELAI_D_ANNULATION_MS,
        data: { action: boutonAnnuler(lead)(id) },
      });
    }
    rappels.current.onTraitee?.(lead);
    return true;
  }

  return { traiter, enCours: handle.isPending };
}
