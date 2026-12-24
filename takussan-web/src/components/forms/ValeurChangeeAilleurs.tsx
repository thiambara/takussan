'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';

interface ValeurChangeeAilleursProps {
  /** La valeur enregistrée, telle que l'écran la dirait ; vide, la ligne dit « vide ». */
  readonly valeur: string;
  /** L'`id` du champ : le bouton disparaît avec la ligne, le focus y va. */
  readonly champId: string;
  readonly onReprendre: () => void;
}

/**
 * TCK-3579 (P303.09) — la ligne sous un champ touché dont la valeur enregistrée a changé pendant la saisie. Elle informe
 * et propose, elle ne bloque jamais « Enregistrer ».
 */
export function ValeurChangeeAilleurs({ valeur, champId, onReprendre }: ValeurChangeeAilleursProps) {
  const t = useTranslations('common.relecture');
  const id = useId();
  return (
    <div role="status" className="mt-1 text-pretty text-xs text-encre-douce" data-slot="valeur-changee-ailleurs">
      <p id={id} className="break-words">{t('changee', { valeur: valeur.trim() === '' ? t('vide') : valeur })}</p>
      <button
        type="button"
        aria-describedby={id}
        className="inline-flex min-h-11 items-center rounded-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring md:min-h-6"
        onClick={() => {
          onReprendre();
          document.getElementById(champId)?.focus();
        }}
      >
        {t('reprendre')}
      </button>
    </div>
  );
}
