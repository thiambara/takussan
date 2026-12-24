'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { buttonVariants } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { hrefDeLaFicheAnnonce, type VueDesAnnonces } from '../annonces/vue';

/**
 * TCK-3387 (P285.07) — l'annonce est validée, mais ses rapprochements n'ont pas pu être relus juste avant : le dire sans
 * bloquer (la règle de TCK-2785 pour les clients). Un toast, et non un message de la fiche : la suivante s'ouvre aussitôt.
 */
export function useAvisDoublonsNonVerifies() {
  const t = useTranslations('superAdmin.pages.radar.listing.matches');
  const toast = useToast();
  return (id: number, vue: Partial<VueDesAnnonces>) =>
    toast.add({
      title: t('unverified', { id: String(id) }),
      type: 'info',
      timeout: 10_000,
      data: {
        action: (
          <Link href={hrefDeLaFicheAnnonce(id, vue)} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            {t('openListing')}
          </Link>
        ),
      },
    });
}
