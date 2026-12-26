'use client';

import { useId, useRef, useState, type RefObject } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { EchecDeLecture } from '@/components/feedback/EchecDeLecture';
import { StatusBadge, type StatusTone } from '@/components/console/StatusBadge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useAgencesDuPrestataire, useQuitterUneAgence } from '@/lib/queries/agences-du-prestataire';
import type { ServiceProviderAgencyEntry } from '@/lib/service-provider-onboarding';

/** Les statuts d'une collaboration (`CollaborationStatus` de l'API), dans l'ordre de la liste. */
const STATUTS = ['active', 'paused', 'ended'] as const;
type Statut = (typeof STATUTS)[number];

const TONS: Readonly<Record<Statut, StatusTone>> = { active: 'success', paused: 'attention', ended: 'neutral' };

const rang = (statut: string | null): number => {
  const i = STATUTS.indexOf(statut as Statut);
  return i === -1 ? STATUTS.length : i;
};

/**
 * TCK-3975 (P335.05) — sous « Prestataire », les agences avec lesquelles la personne travaille : son profil n'en porte
 * aucune (il en sert plusieurs), donc la carte ne pouvait pas les dire. Une pause est un geste de l'agence : elle se
 * lit, et rien ici ne la lève (TCK-592).
 */
export function AgencesDuPrestataire() {
  const t = useTranslations('profile.myProfiles.agences');
  const titreId = useId();
  const titreRef = useRef<HTMLHeadingElement>(null);
  const lecture = useAgencesDuPrestataire();
  const agences = lecture.data?.data.toSorted(
    (a, b) => rang(a.status) - rang(b.status) || a.agency.name.localeCompare(b.agency.name),
  );

  return (
    <div className="space-y-2 border-t border-border pt-3">
      <h3 ref={titreRef} id={titreId} tabIndex={-1} className="text-sm font-semibold text-foreground outline-none">
        {t('title')}
      </h3>
      <EchecDeLecture lectures={[lecture]} message={t('error')} />
      {lecture.isPending ? <Skeleton className="h-12 rounded-lg" /> : null}
      {agences?.length === 0 ? <p className="text-sm text-muted-foreground">{t('empty')}</p> : null}
      {agences && agences.length > 0 ? (
        <ul aria-labelledby={titreId} className="divide-y divide-border">
          {agences.map((ligne) => (
            <LigneDAgence key={ligne.collaboration_id} ligne={ligne} titreRef={titreRef} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

interface LigneDAgenceProps {
  readonly ligne: ServiceProviderAgencyEntry;
  readonly titreRef: RefObject<HTMLHeadingElement | null>;
}

function LigneDAgence({ ligne, titreRef }: LigneDAgenceProps) {
  const t = useTranslations('profile.myProfiles.agences');
  const tCommon = useTranslations('common.actions');
  const messageErreur = useMessageErreurApi();
  const toast = useToast();
  const quitter = useQuitterUneAgence(ligne.collaboration_id);
  const [ouvert, setOuvert] = useState(false);
  const partie = useRef(false);

  const agence = ligne.agency.name;
  // Un statut que le front ne connaît pas encore ne s'affiche pas plutôt qu'en code.
  const statut = STATUTS.find((s) => s === ligne.status);

  const ouvrir = () => {
    quitter.reset();
    setOuvert(true);
  };

  const confirmer = () =>
    quitter.mutate(undefined, {
      onSuccess: () => {
        partie.current = true;
        setOuvert(false);
        toast.add({ title: t('leave.done', { agence }), type: 'success' });
      },
    });

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-foreground">{agence}</span>
          {statut ? <StatusBadge tone={TONS[statut]} label={t(`statuts.${statut}`)} /> : null}
        </div>
        {statut === 'paused' ? <p className="text-xs text-muted-foreground">{t('pausedHint')}</p> : null}
      </div>
      {statut === 'active' || statut === 'paused' ? (
        <Button variant="outline" size="sm" onClick={ouvrir} aria-label={t('leave.actionFor', { agence })}>
          {t('leave.action')}
        </Button>
      ) : null}

      <Dialog open={ouvert} onOpenChange={(suivant) => (!suivant && !quitter.isPending ? setOuvert(false) : undefined)}>
        {/* L'agence quittée, le bouton d'ouverture disparaît et la ligne change de place : le focus va au titre, qui reste. */}
        <DialogContent finalFocus={() => (partie.current ? titreRef.current : true)}>
          <DialogHeader>
            <DialogTitle>{t('leave.title', { agence })}</DialogTitle>
            <DialogDescription>{t('leave.description', { agence })}</DialogDescription>
          </DialogHeader>
          {quitter.error ? (
            <p role="alert" className="text-sm text-destructive">
              {messageErreur(quitter.error, t('leave.failed'))}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOuvert(false)} disabled={quitter.isPending}>
              {tCommon('cancel')}
            </Button>
            <Button variant="destructive" onClick={confirmer} enAttente={quitter.isPending}>
              {quitter.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              {t('leave.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}
