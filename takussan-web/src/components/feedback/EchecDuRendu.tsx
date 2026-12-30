'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { ErrorState } from './ErrorState';

interface EchecDuRenduProps {
  /** Le texte de la panne, déjà traduit ; par défaut `common.status.error`. */
  readonly message?: ReactNode;
  readonly className?: string;
}

/**
 * P286 (TCK-3380) — l'échec d'une lecture faite par la PAGE SERVEUR, à la place de ce qu'elle aurait montré.
 *
 * Le pendant d'`EchecDeLecture` quand il n'y a pas de requête React Query à relancer : « Réessayer » relit la page
 * (`router.refresh()`), sur la même URL et sans perdre l'état des composants montés, donc la saisie en cours.
 */
export function EchecDuRendu({ message, className }: EchecDuRenduProps) {
  const t = useTranslations('common');
  const router = useRouter();
  return (
    <ErrorState
      className={className}
      message={message ?? t('status.error')}
      onRetry={() => router.refresh()}
      retryLabel={t('actions.retry')}
    />
  );
}

export type { EchecDuRenduProps };
