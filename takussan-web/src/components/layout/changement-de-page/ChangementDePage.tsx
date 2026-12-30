'use client';

import { usePathname } from 'next/navigation';

import { useFocusDeLaPage, type ChoixDUnePage } from './useFocusDeLaPage';
import { usePositionDuContenu } from './usePositionDuContenu';

interface ChangementDePageProps {
  /** L'`id` du `<main>` de la coque. */
  readonly contenu: string;
  readonly choix: ChoixDUnePage;
}

/**
 * ADR-0156 — ce que la coque fait au changement de page, et que Next ne fait pas : poser le focus sur elle après un choix
 * dans le menu (`useFocusDeLaPage`), rendre la position au retour (`usePositionDuContenu`). Une seule brique, montée par les
 * coques de `/app` et de `/super-admin` APRÈS leur `<main>` : ses effets passent alors après ceux de la page. L'annonce, elle,
 * est tenue par le layout racine (`AnnonceDeLaPage`).
 */
export function ChangementDePage({ contenu, choix }: ChangementDePageProps) {
  const chemin = usePathname();
  useFocusDeLaPage(chemin, contenu, choix);
  usePositionDuContenu(chemin, contenu);
  return null;
}
