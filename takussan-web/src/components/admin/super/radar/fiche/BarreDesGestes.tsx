'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import type { CorrectionsFiche } from './useCorrectionsFiche';
import { useMessageEchecFiche } from './useMessageEchecFiche';
import type { GestesFiche } from './useGestesFiche';

interface BarreDesGestesProps {
  readonly gestes: GestesFiche;
  readonly stoppee: boolean;
  readonly onDoublon: () => void;
  readonly onEcarter: () => void;
}

function Raccourci({ children }: { readonly children: string }) {
  return (
    <kbd className="ml-1.5 hidden rounded border border-current/20 px-1 font-sans text-[calc(var(--spacing)*2.8)] font-medium opacity-75 sm:inline">
      {children}
    </kbd>
  );
}

/**
 * TCK-2387 — les trois gestes de la fiche, chacun avec son raccourci affiché et déclaré
 * (`aria-keyshortcuts`) : valider (`⌘/Ctrl + Entrée`, actif même dans un champ), doublon (`D`) et écarter
 * (`E`), ces deux-là hors d'une zone de saisie. Les raccourcis eux-mêmes vivent dans
 * {@link useRaccourcisFiche} ; ici, les boutons — le seul recours à la souris et au tactile.
 */
export function BarreDesGestes({ gestes, stoppee, onDoublon, onEcarter }: BarreDesGestesProps) {
  const t = useTranslations('superAdmin.pages.radar.listing.gestures');
  const aucun = !gestes.peutValider && !gestes.peutFermer;

  return (
    <div role="group" aria-label={t('label')} className="flex flex-wrap items-center gap-2 max-sm:w-full sm:ml-auto" data-testid="radar-gestes">
      {aucun ? (
        <p className="text-sm text-muted-foreground">{stoppee ? t('doNotContact') : t('unavailable')}</p>
      ) : null}
      <Button
        type="button"
        className="max-sm:h-11 max-sm:flex-1"
        disabled={!gestes.peutValider || gestes.enCours}
        aria-keyshortcuts="Control+Enter Meta+Enter"
        onClick={() => void gestes.valider()}
      >
        {gestes.enCours ? t('working') : t('validate')}
        <Raccourci>{t('validateKeys')}</Raccourci>
      </Button>
      <Button
        type="button"
        variant="outline"
        className="max-sm:h-11"
        disabled={!gestes.peutFermer || gestes.enCours}
        aria-keyshortcuts="D"
        onClick={onDoublon}
      >
        {t('duplicate')}
        <Raccourci>D</Raccourci>
      </Button>
      <Button
        type="button"
        variant="outline"
        className="max-sm:h-11"
        disabled={!gestes.peutFermer || gestes.enCours}
        aria-keyshortcuts="E"
        onClick={onEcarter}
      >
        {t('discard')}
        <Raccourci>E</Raccourci>
      </Button>
    </div>
  );
}

interface BarreDeFicheProps extends BarreDesGestesProps {
  /** Le formulaire des champs : « Enregistrer » le soumet de l'extérieur (`form=`). */
  readonly formulaire: string;
  readonly corrections: CorrectionsFiche;
  readonly editable: boolean;
  /** L'échec d'un geste, dit avec celui de l'enregistrement (hors dialogue). */
  readonly erreurGeste?: unknown;
  /** Un geste s'est arrêté sans être refusé (de nouveaux rapprochements sont apparus). */
  readonly avertissementGeste?: string;
}

/**
 * TCK-3066 (audit 12, chantier D) — la barre collante d'UNE ligne, sous les deux colonnes : « Enregistrer » à gauche
 * (« 2 corrections non enregistrées », « Annuler les corrections ») ; Valider, Doublon, Écarter à droite. Ses messages
 * (refus, avertissement, enregistrement) passent dessous, sur toute la largeur.
 */
export function BarreDeFiche({ formulaire, corrections, editable, erreurGeste, avertissementGeste, ...gestes }: BarreDeFicheProps) {
  const t = useTranslations('superAdmin.pages.radar.listing');
  const messageDEchec = useMessageEchecFiche();

  return (
    <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t bg-card px-4 py-3 md:-mx-7 md:px-7" data-testid="radar-fiche-actions">
      <div className="flex flex-wrap items-center gap-3">
        {editable ? (
          <>
            <Button type="submit" form={formulaire} variant="outline" disabled={corrections.nombre === 0 || corrections.enCours}>
              {corrections.enCours ? t('actions.saving') : t('actions.save')}
            </Button>
            {corrections.nombre > 0 ? (
              <>
                <span className="text-[0.75rem] text-warning">{t('actions.dirty', { count: corrections.nombre })}</span>
                <Button type="button" variant="ghost" size="sm" disabled={corrections.enCours} onClick={corrections.abandonner}>
                  {t('actions.discard')}
                </Button>
              </>
            ) : null}
          </>
        ) : null}
        <BarreDesGestes {...gestes} />
      </div>
      {corrections.erreur || erreurGeste ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {corrections.erreur ? messageDEchec(corrections.erreur) : messageDEchec(erreurGeste, t('errors.gestureFailed'))}
        </p>
      ) : null}
      {avertissementGeste ? (
        <p role="status" className="mt-2 text-sm font-medium text-warning" data-testid="radar-geste-avertissement">
          {avertissementGeste}
        </p>
      ) : null}
      {corrections.enregistre && corrections.nombre === 0 && !erreurGeste ? (
        <p role="status" className="mt-2 text-sm text-muted-foreground">{t('actions.saved')}</p>
      ) : null}
    </div>
  );
}
