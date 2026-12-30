'use client';

import { useTranslations } from 'next-intl';

import { ErreurDeLecture } from '@/components/feedback/ErreurDeLecture';

interface EchecDuBrouillonProps {
  /** `useWizardDraft().lectureEnEchec`. */
  readonly erreur: Error;
  /** `useWizardDraft().relire`. */
  readonly onRelire: () => void;
  readonly className?: string;
}

/**
 * TCK-3381 (P285.01) — le brouillon n'a pas pu être lu : à la place du formulaire vierge, dont la première frappe
 * remplacerait la saisie gardée sur le serveur.
 */
export function EchecDuBrouillon({ erreur, onRelire, className }: EchecDuBrouillonProps) {
  const t = useTranslations('common');
  return (
    <ErreurDeLecture
      erreur={erreur}
      message={t('status.error')}
      onRetry={onRelire}
      retryLabel={t('actions.retry')}
      className={className}
    />
  );
}
