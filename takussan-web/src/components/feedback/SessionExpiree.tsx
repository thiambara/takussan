'use client';

import { useTranslations } from 'next-intl';

import { useSeReconnecter } from '@/hooks/useSeReconnecter';

import { ErrorState } from './ErrorState';

/** TCK-3212 (P262.08) — le bloc d'une lecture refusée en 401 : aucune reprise n'aboutirait, seule la connexion répare. */
export function SessionExpiree({ className }: { readonly className?: string }) {
  const t = useTranslations('errors.session');
  return <ErrorState className={className} message={t('titre')} onRetry={useSeReconnecter()} retryLabel={t('reconnecter')} />;
}
