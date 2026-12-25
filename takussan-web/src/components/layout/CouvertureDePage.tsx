'use client';

import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from 'react';
import { onlineManager } from '@tanstack/react-query';

import { cn } from '@/lib/utils';

/**
 * Ce qu'un geste sur la couverture dirait à la page : un appui « hors du panneau » le fermerait, `Échap` aussi.
 *
 * ⚠ Aucun gestionnaire React ne reçoit donc rien sous une couverture. L'action native, elle, reste : un lien s'ouvre.
 */
const EVENEMENTS_TUS = [
  'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend',
  'keydown', 'keyup', 'focusin', 'focusout', 'focus', 'blur',
] as const;

type CouvertureDePageProps = Omit<ComponentPropsWithoutRef<'dialog'>, 'open' | 'onCancel' | 'closedby'>;

/**
 * TCK-3460 (P294.04), TCK-3722 (P316.02) — recouvre la page ouverte au lieu de la quitter : elle reste montée dessous,
 * inerte, avec sa saisie. L'arrêt complet et la session fermée s'en servent.
 *
 * Un `<dialog>` natif et modal : la couche supérieure du navigateur passe au-dessus de tout z-index et rend inerte le
 * document ENTIER, panneaux et dialogues déjà ouverts compris — ils sont portés hors de `{children}`, un `inert` posé
 * sur la page ne les toucherait pas.
 */
export function CouvertureDePage({ className, ...props }: CouvertureDePageProps) {
  const ref = useRef<HTMLDialogElement>(null);

  // Une lecture refusée sous la couverture ferait passer la page en erreur, et démonterait sa saisie : les lectures
  // attendent la fin, comme hors ligne. Un `online` du navigateur reçu entre-temps ne les relance pas.
  useLayoutEffect(() => {
    const suspendre = () => {
      if (onlineManager.isOnline()) onlineManager.setOnline(false);
    };
    suspendre();
    const desabonner = onlineManager.subscribe(suspendre);
    return () => {
      desabonner();
      onlineManager.setOnline(navigator.onLine);
    };
  }, []);

  useLayoutEffect(() => {
    const dialogue = ref.current;
    if (!dialogue) return;
    const taire = (evenement: Event) => evenement.stopImmediatePropagation();
    // Avant l'ouverture et jusqu'après la fermeture : la page ne voit pas partir puis revenir son focus.
    EVENEMENTS_TUS.forEach((nom) => window.addEventListener(nom, taire, true));
    const garderOuvert = () => {
      if (!dialogue.open) dialogue.showModal();
    };
    garderOuvert();
    dialogue.addEventListener('close', garderOuvert);
    return () => {
      dialogue.removeEventListener('close', garderOuvert);
      dialogue.close();
      EVENEMENTS_TUS.forEach((nom) => window.removeEventListener(nom, taire, true));
    };
  }, []);

  return (
    <dialog
      ref={ref}
      data-couverture-de-page=""
      closedby="none"
      onCancel={(e) => e.preventDefault()}
      className={cn(
        'm-0 h-dvh max-h-none w-full max-w-none flex-col overflow-y-auto bg-background text-foreground outline-none open:flex',
        className,
      )}
      {...props}
    />
  );
}
