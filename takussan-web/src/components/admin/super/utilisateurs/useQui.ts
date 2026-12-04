'use client';

import { useTranslations } from 'next-intl';

import { entreesTriees, type EntreeQui } from './personne';

/**
 * TCK-3087 — « qui est cette personne ? », en clair : « Locataire chez Dakar Immo », « Agent · Thiès Properties »,
 * « Admin de Dakar Immo », « Opérateur · Support », « Cliente · aucune agence ». Jamais un code (`agency_admin`), jamais
 * « agence 1 », jamais « — » pour une personne rattachée.
 *
 * `liste` : le premier rattachement, puis « +N » ; `fiche` : tous, séparés par « ; ».
 */
export function useQui() {
  const t = useTranslations('superAdmin.personnes.qui');
  const tNiveau = useTranslations('superAdmin.operatorLevels');
  const phrase = (e: EntreeQui): string => {
    const agence = e.agency?.name ?? t('agenceSansNom');
    switch (e.kind) {
      case 'operator':
        return t('operator', { niveau: e.level && tNiveau.has(`${e.level}.label`) ? tNiveau(`${e.level}.label`) : t('niveauInconnu') });
      case 'agency_admin':
      case 'agent':
      case 'owner':
      case 'tenant':
        return t(e.kind, { agence });
      case 'service_provider':
        return t('service_provider');
      default:
        return t('customer');
    }
  };
  return (entrees: readonly EntreeQui[], forme: 'liste' | 'fiche'): string => {
    const triees = entreesTriees(entrees.length ? entrees : [{ kind: 'customer' }]);
    const premieres = triees.map(phrase).filter((p, i, toutes) => toutes.indexOf(p) === i);
    if (forme === 'fiche') return premieres.join(' ; ');
    return premieres.length > 1 ? t('plus', { premiere: premieres[0], n: premieres.length - 1 }) : premieres[0];
  };
}
