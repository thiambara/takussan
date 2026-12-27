'use client';

import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { EchecDeLecture } from '@/components/feedback/EchecDeLecture';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { useChangerLaCollaboration, usePassagesAVenir } from '@/lib/queries/collaboration-du-prestataire';

interface MettreEnPauseProps {
  readonly agencyId: number;
  readonly profilId: number;
  readonly nom: string;
  readonly onFermer: () => void;
}

/**
 * TCK-4052 (P354.07, ADR-0118) — avant la pause, l'agence lit les passages à venir de ce prestataire chez elle, et chacun
 * mène à sa fiche, ouverte sur le choix d'un autre prestataire. La pause reste possible sans le faire, et garde ses effets.
 */
export function MettreEnPause({ agencyId, profilId, nom, onFermer }: MettreEnPauseProps) {
  const t = useTranslations('serviceProviders.carnet.pause');
  const tCommon = useTranslations('common.actions');
  const f = useFormatteurs();
  const toast = useToast();
  const messageErreur = useMessageErreurApi();
  const lecture = usePassagesAVenir(agencyId, profilId);
  const changer = useChangerLaCollaboration(agencyId);
  const passages = lecture.data?.data ?? [];
  const total = lecture.data?.meta.total ?? 0;

  return (
    <Dialog open onOpenChange={(ouvert) => (!ouvert && !changer.isPending ? onFermer() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('titre', { nom })}</DialogTitle>
          <DialogDescription>{t('texte')}</DialogDescription>
        </DialogHeader>
        {lecture.isPending ? <Skeleton className="h-16 rounded-lg" /> : null}
        <EchecDeLecture lectures={[lecture]} message={t('lectureEchouee')} />
        {total > 0 ? (
          <div data-slot="passages-a-venir" className="space-y-2 text-sm">
            <p className="font-medium">{t('passages', { count: total })}</p>
            <ul className="max-h-60 divide-y divide-border overflow-y-auto">
              {passages.map((p) => (
                <li key={p.id} className="py-2">
                  <Link href={`/app/maintenance/${p.id}?geste=reassigner`} className="font-medium text-primary-deep hover:underline">
                    {p.title}
                  </Link>
                  <span className="block text-muted-foreground">
                    {[f.dateTime(p.scheduled_at), p.property_title].filter(Boolean).join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
            {total > passages.length ? <p className="text-muted-foreground">{t('autres', { count: total - passages.length })}</p> : null}
          </div>
        ) : null}
        {changer.error ? (
          <p role="alert" className="text-sm text-destructive">
            {messageErreur(changer.error, t('echec'))}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onFermer} disabled={changer.isPending}>
            {tCommon('cancel')}
          </Button>
          <Button
            disabled={lecture.isPending}
            enAttente={changer.isPending}
            onClick={() =>
              changer.mutate({ profilId, status: 'paused' }, {
                onSuccess: () => {
                  toast.add({ title: t('faite', { nom }), type: 'success' });
                  onFermer();
                },
              })
            }
          >
            {changer.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {t('confirmer')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
