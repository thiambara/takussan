'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useFormatteurs, type Formatteurs } from '@/lib/format/useFormatteurs';
import { cn } from '@/lib/utils';

/**
 * TCK-3976 (P344.08) — le brouillon du compte, dans l'assistant d'annonce connecté et le nouveau bail : dire qu'on le
 * reprend, dire quand il a été enregistré, et l'effacer.
 */

/** Du même jour au fuseau de Dakar, que `date` applique. */
function duJour(instant: string, { date }: Formatteurs, maintenant: Date = new Date()): boolean {
  return date(instant) === date(maintenant);
}

/** « brouillon enregistré à 10:42 » ; dès qu'il n'est plus du jour, « … le 20 oct. à 10:42 ». */
export function useMomentDuBrouillon(): (enregistreLe: string) => string {
  const t = useTranslations('wizardDrafts.brouillon');
  const f = useFormatteurs();
  return (enregistreLe) =>
    duJour(enregistreLe, f)
      ? t('enregistreA', { heure: f.heure(enregistreLe) })
      : t('enregistreLe', { date: f.jourMois(enregistreLe), heure: f.heure(enregistreLe) });
}

interface BrouillonReprisProps {
  /** L'instant du dernier enregistrement ; `null` : il n'est pas dit. */
  readonly enregistreLe: string | null;
  /** Le nouveau bail le dit déjà dans son en-tête de bureau. */
  readonly classeDuMoment?: string;
  /** « Effacer ce brouillon ». */
  readonly geste?: React.ReactNode;
  readonly className?: string;
}

/** « Nous avons repris votre brouillon… », sa date, et de quoi l'effacer. */
export function BrouillonRepris({ enregistreLe, classeDuMoment, geste, className }: BrouillonReprisProps) {
  const t = useTranslations('wizardDrafts.brouillon');
  const moment = useMomentDuBrouillon();
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-x-4 text-sm text-muted-foreground', className)}>
      <div className="min-w-0">
        <p role="status">{t('repris')}</p>
        {enregistreLe ? (
          <p className={cn('text-xs first-letter:uppercase', classeDuMoment)} data-testid="moment-du-brouillon">
            {moment(enregistreLe)}
          </p>
        ) : null}
      </div>
      {geste}
    </div>
  );
}

/** « Brouillon effacé. » : le formulaire vient d'être remonté vierge, la ligne reprend le focus que le dialogue a perdu. */
export function BrouillonEfface({ className }: { readonly className?: string }) {
  const t = useTranslations('wizardDrafts.brouillon');
  const ligne = useRef<HTMLParagraphElement>(null);
  useEffect(() => ligne.current?.focus(), []);
  return (
    <p ref={ligne} role="status" tabIndex={-1} className={cn('text-sm text-muted-foreground outline-none', className)}>
      {t('efface')}
    </p>
  );
}

interface EffacerCeBrouillonProps {
  /** Efface le brouillon et remonte le formulaire vierge ; `false` : le serveur a refusé, rien n'a changé. */
  readonly onEffacer: () => Promise<boolean>;
  /** Le formulaire porte aussi des photos, perdues avec lui. */
  readonly avecPhotos?: boolean;
  readonly desactive?: boolean;
  readonly className?: string;
}

export function EffacerCeBrouillon({ onEffacer, avecPhotos = false, desactive = false, className }: EffacerCeBrouillonProps) {
  const t = useTranslations('wizardDrafts.brouillon');
  const tActions = useTranslations('common.actions');
  const [ouvert, setOuvert] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [echec, setEchec] = useState(false);

  const confirmer = async () => {
    setEchec(false);
    setEnCours(true);
    const efface = await onEffacer();
    setEnCours(false);
    if (efface) setOuvert(false);
    else setEchec(true);
  };

  return (
    <>
      <button
        type="button"
        disabled={desactive}
        onClick={() => setOuvert(true)}
        className={cn(
          'min-h-11 flex-none self-start text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground disabled:pointer-events-none disabled:opacity-50',
          className,
        )}
      >
        {t('effacer')}
      </button>
      <Dialog
        open={ouvert}
        onOpenChange={(suivant) => {
          if (enCours) return;
          setEchec(false);
          setOuvert(suivant);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('effacerTitre')}</DialogTitle>
            <DialogDescription>{t(avecPhotos ? 'effacerTexteAvecPhotos' : 'effacerTexte')}</DialogDescription>
          </DialogHeader>
          {echec ? (
            <p role="alert" className="text-sm text-destructive">
              {t('effacerEchec')}
            </p>
          ) : null}
          <div className="flex justify-between gap-2">
            <Button type="button" variant="ghost" disabled={enCours} onClick={() => setOuvert(false)}>
              {tActions('cancel')}
            </Button>
            <Button type="button" variant="destructive" disabled={enCours} onClick={() => void confirmer()}>
              {t('effacerConfirmer')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
