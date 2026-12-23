'use client';

import { useTranslations } from 'next-intl';

import { useMyProfiles } from '@/hooks/useProfiles';
import { estAgentSurSaFichePublique } from '@/lib/profil/agent-de-la-fiche-publique';

import type { NumeroVerifie } from './CoordonneesPublication';

/**
 * TCK-3302 (P278.01) — ce que deviennent les numéros du bloc « Vos coordonnées pour les intéressés ».
 *
 * Sur la fiche d'un bien, un numéro n'est révélé qu'au geste du visiteur. La fiche publique d'un AGENT porte en
 * plus son numéro principal, en clair (TCK-441) : la promesse « qu'à leur demande » ne lui est pas faite.
 * Tant que ses espaces sont inconnus (lecture en cours ou refusée), aucune des deux promesses n'est écrite ; la
 * ligne garde sa place.
 */
export function PhraseDesNumeros({ numeros }: { readonly numeros: readonly NumeroVerifie[] }) {
  const t = useTranslations('property.form.publishContact');
  const { data: espaces } = useMyProfiles();

  let phrase: string | null = null;
  if (espaces && estAgentSurSaFichePublique(espaces.data)) {
    // Le second numéro ne paraît pas sur la fiche publique : dès qu'il est là, même seul (le principal reste à
    // vérifier), la phrase nomme le principal.
    phrase = numeros.some((n) => n.kind === 'secondary') ? t('subtitleManyAgent') : t('subtitleAgent');
  } else if (espaces) {
    phrase = numeros.length > 1 ? t('subtitleMany') : t('subtitle');
  }

  return <p className="min-h-4 text-xs text-muted-foreground">{phrase}</p>;
}
