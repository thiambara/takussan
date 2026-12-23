'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { erreurAMontrer, lectureManquante, type LectureEnErreur } from '@/lib/nature-de-l-erreur';

import { ErreurDeLecture } from './ErreurDeLecture';

/** Ce qu'il faut d'une lecture React Query pour dire son échec et la relancer. */
export interface LectureRelancable extends Partial<LectureEnErreur> {
  readonly refetch?: () => unknown;
}

interface EchecDeLectureProps {
  /** Les lectures dont dépend le bloc : une seule qui manque suffit à le remplacer. */
  readonly lectures: readonly LectureRelancable[];
  /** Le texte de la panne ; par défaut `common.status.error`. */
  readonly message?: ReactNode;
  readonly className?: string;
}

/**
 * P269.01 à P269.11 — l'échec d'un bloc, à la place de son état vide.
 *
 * Rend `ErreurDeLecture` si l'une des lectures a échoué sans avoir jamais rendu de réponse
 * (`lectureManquante`), rien sinon. « Réessayer » ne relance que celles qui manquent.
 */
export function EchecDeLecture({ lectures, message, className }: EchecDeLectureProps) {
  const t = useTranslations('common');
  const manquantes = lectures.filter(lectureManquante);
  if (manquantes.length === 0) return null;
  return (
    <ErreurDeLecture
      className={className}
      erreur={erreurAMontrer(...manquantes.map((l) => l.error))}
      message={message ?? t('status.error')}
      onRetry={() => manquantes.forEach((l) => void l.refetch?.())}
      retryLabel={t('actions.retry')}
    />
  );
}

export type { EchecDeLectureProps };
