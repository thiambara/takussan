'use client';

import { useContext, useEffect, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { MailX } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { EmptyState } from '@/components/feedback';
import { OublierLaFiche } from '@/components/layout/RetenirLaFiche';
import { Button } from '@/components/ui/button';
import { erreurRemplaceLEcran, natureDeLErreur } from '@/lib/nature-de-l-erreur';
import { type ContactLead, contactLeadsQueryKeys, useContactLead } from '@/lib/queries/contact-leads';

export interface DemandeDeLUrl {
  /** La demande à montrer ; `null` : aucune n'est demandée, ou elle n'est pas (ou plus) là. */
  readonly demande: ContactLead | null;
  /** Première lecture en cours : rien à montrer encore, et rien d'autre à ouvrir à la place. */
  readonly enLecture: boolean;
  /** L'API ne la laisse plus lire (403), ou elle n'existe plus (404) : {@link DemandePerdue} la remplace. */
  readonly perdue: boolean;
}

/**
 * P262.05 (TCK-3164) — la demande que désigne `?ouverte=` : la ligne de la page servie, sinon sa propre lecture.
 *
 * Sortie de la liste (attribuée à un collègue, traitée), elle reste à l'écran le temps de cette lecture, et si la
 * lecture tombe en panne. Refusée ou introuvable, elle est PERDUE : retirée du cache avec les pages gardées des
 * autres vues, qui peuvent la porter, et la boîte est relue. La perte est retenue ici, et non lue sur la seule
 * erreur : vider le cache efface aussi l'erreur. Elle est levée quand la boîte rend de nouveau la demande, ou
 * quand l'URL en désigne une autre.
 */
export function useDemandeDeLUrl(id: number | null, lignes: readonly ContactLead[]): DemandeDeLUrl {
  const queryClient = useContext(QueryClientContext);
  const [idPerdue, setIdPerdue] = useState<number | null>(null);
  const [vue, setVue] = useState<ContactLead | null>(null);

  const dansLaListe = id !== null ? (lignes.find((l) => l.id === id) ?? null) : null;
  const perdue = id !== null && idPerdue === id && dansLaListe === null;
  const lecture = useContactLead(id !== null && dansLaListe === null && !perdue ? id : null);
  const refusee = lecture.isError && ['refus', 'introuvable'].includes(natureDeLErreur(lecture.error));
  const trouvee = dansLaListe ?? (erreurRemplaceLEcran(lecture) ? null : (lecture.data?.data ?? null));

  // États ajustés pendant le rendu (patron React) : aucun rendu ne montre la demande après son refus.
  if (idPerdue !== null && !perdue) setIdPerdue(null);
  if (refusee && !perdue) setIdPerdue(id);
  if (refusee && vue !== null) setVue(null);
  if (trouvee !== null && trouvee !== vue) setVue(trouvee);

  useEffect(() => {
    if (!perdue || !queryClient) return;
    queryClient.removeQueries({ queryKey: contactLeadsQueryKeys.detail(id) });
    queryClient.removeQueries({ queryKey: contactLeadsQueryKeys.all, type: 'inactive' });
    void queryClient.invalidateQueries({ queryKey: contactLeadsQueryKeys.all });
  }, [perdue, id, queryClient]);

  if (perdue || refusee) return { demande: null, enLecture: false, perdue: true };
  const demande = trouvee ?? (id !== null && vue?.id === id ? vue : null);
  return { demande, enLecture: demande === null && lecture.isLoading, perdue: false };
}

/** L'état qui remplace la demande : au téléphone en plein écran, au bureau dans le panneau de droite. */
export function DemandePerdue({ id, onRetour }: { readonly id: number; readonly onRetour: () => void }) {
  const t = useTranslations('contactLeads.detail');
  return (
    <div role="alert" data-slot="demande-perdue" className="flex min-w-0 flex-1 items-center justify-center bg-background">
      <OublierLaFiche chemin={`/app/leads?ouverte=${id}`} />
      <EmptyState
        variant="nue"
        icon={<MailX className="size-6" strokeWidth={1.75} aria-hidden="true" />}
        title={t('gone')}
        action={
          <Button type="button" variant="outline" onClick={onRetour}>
            {t('backToList')}
          </Button>
        }
      />
    </div>
  );
}
