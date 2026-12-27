'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';

import { buttonVariants } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';

/** Le temps de lire l'avis et de suivre son lien. */
const DUREE_DE_L_AVIS_MS = 10_000;

export interface OptionsDeFinDEnvoi {
  /** Relire la page d'arrivée (`router.refresh`), après la navigation. */
  readonly rafraichir?: boolean;
  /** L'écran a déjà levé son propre toast de succès : pas de second avis. */
  readonly dejaDit?: boolean;
}

/**
 * TCK-3678 (P316.03) — LA navigation d'une fin d'envoi. Une réponse de l'API arrive aussi à un écran que la personne a
 * quitté : y naviguer l'arrachait à la page où elle était passée, et à sa saisie. La navigation ne part donc que si
 * l'écran est encore monté ; sinon un avis dit que c'est enregistré, avec le lien vers la page où l'écran l'aurait menée.
 *
 * Le libellé du lien est traduit ICI : l'avis est rendu par le `<Toaster />` de la coque, sous un autre dictionnaire
 * (cf. `LienBoosterApresPublication`).
 */
export function useFinDEnvoi() {
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations('ui.finDEnvoi');
  const monte = useRef(true);
  useEffect(() => {
    monte.current = true;
    return () => {
      monte.current = false;
    };
  }, []);

  return (destination: string, { rafraichir = false, dejaDit = false }: OptionsDeFinDEnvoi = {}) => {
    if (monte.current) {
      router.push(destination);
      if (rafraichir) router.refresh();
      return;
    }
    if (dejaDit) return;
    toast.add({
      title: t('titre'),
      type: 'success',
      timeout: DUREE_DE_L_AVIS_MS,
      data: {
        action: (
          <Link href={destination} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            {t('ouvrir')}
          </Link>
        ),
      },
    });
  };
}
