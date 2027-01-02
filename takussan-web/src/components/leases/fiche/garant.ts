'use client';

import { useTranslations } from 'next-intl';

import { nomCompletDe } from '@/lib/identite';
import type { LeaseGuarantor } from '@/lib/queries/leases';

/** TCK-4105 — ce que la fiche du bail écrit d'un garant, hors de la feuille qui le saisit (`FeuilleDesGarants`, zod). */
export const nomDuGarant = (g: Pick<LeaseGuarantor, 'first_name' | 'last_name'>) => nomCompletDe(g) ?? '';

/** « pièce d'identité renseignée / manquante », sur une ligne modifiable seulement (l'API ne la sert qu'à elle). */
export function useEtatDeLaPiece() {
  const t = useTranslations('lease.guarantor');
  return (g: LeaseGuarantor): string | null => (g.id_on_file === undefined ? null : g.id_on_file ? t('pieceRenseignee') : t('pieceManquante'));
}
