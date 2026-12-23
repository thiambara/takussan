import { getTranslations } from 'next-intl/server';

import type { Locale } from '@/i18n/config';
import { nomAbrege } from '@/lib/fiche-publique';
import { formatMontant } from '@/lib/format/currency';
import type { AgencyDto } from '@/lib/queries/public-agency';
import type { AgentDto } from '@/lib/queries/public-agent';
import type { PropertyDetail } from '@/types/property';

import type { CarteDePartage } from './image-de-partage';

/**
 * Ce que l'image de partage d'une fiche, d'une agence ou d'un agent affiche — TCK-3023.
 *
 * Des fonctions pures sur les données déjà lues par la page (mêmes requêtes, même cache) : les
 * libellés viennent de next-intl dans la langue DE L'URL, passée en argument, jamais devinée.
 */

/** « Mermoz · Dakar », sans rien inventer quand l'un manque. */
function lieuDe(...morceaux: (string | null | undefined)[]): string | null {
  const presents = morceaux.map((m) => (m ?? '').trim()).filter(Boolean);
  return presents.length > 0 ? presents.join(' · ') : null;
}

/**
 * La carte d'un bien : le prix COMME SUR LA FICHE (`PropertyPrice` : `formatMontant` de la devise,
 * période courte d'une location), le contrat, le quartier et la ville, le titre, la photo.
 */
export async function carteDeBien(bien: PropertyDetail, locale: Locale): Promise<CarteDePartage> {
  const tPeriodes = await getTranslations({ locale, namespace: 'property.rentPeriodsShort' });
  const tContrats = await getTranslations({ locale, namespace: 'property.contractTypes' });
  const loue = bien.contract_type === 'rent';
  return {
    surtitre: bien.contract_type ? tContrats(loue ? 'rentLong' : 'saleLong') : null,
    principal: formatMontant(bien.price, bien.currency ?? 'XOF'),
    complement: loue ? `/ ${tPeriodes(bien.rent_period ?? 'monthly')}` : null,
    lieu: lieuDe(bien.location.quarter, bien.location.city),
    detail: bien.title,
    photo: bien.main_photo_url,
  };
}

/** « 12 biens · Note 4,8/5 (23 avis) » — la note seulement quand il y en a une. */
async function resumeDuProfil(
  locale: Locale,
  biens: number,
  avis: { readonly average: number | null; readonly count: number } | undefined,
): Promise<string> {
  const t = await getTranslations({ locale, namespace: 'meta.shareImage' });
  const morceaux = [t('listings', { count: biens })];
  if (avis && avis.average !== null && avis.count > 0) {
    const note = new Intl.NumberFormat(locale === 'en' ? 'en' : 'fr', { maximumFractionDigits: 1 }).format(avis.average);
    morceaux.push(t('rating', { note, count: avis.count }));
  }
  return morceaux.join(' · ');
}

export async function carteDAgence(agence: AgencyDto, locale: Locale): Promise<CarteDePartage> {
  const t = await getTranslations({ locale, namespace: 'meta.shareImage' });
  return {
    surtitre: t('agency'),
    principal: agence.name,
    lieu: lieuDe(agence.city),
    detail: await resumeDuProfil(locale, agence.portfolio_count, agence.reviews),
    vignette: agence.logo_url,
  };
}

/**
 * La carte d'un agent — ou d'un propriétaire, dont le nom reste ABRÉGÉ comme partout ailleurs
 * (TCK-2523 : « Sokhna G. ») ; tout ce qui n'est pas explicitement `agent` est un propriétaire
 * (TCK-573), comme sur la page.
 */
export async function carteDAgent(agent: AgentDto, locale: Locale): Promise<CarteDePartage> {
  const t = await getTranslations({ locale, namespace: 'meta.shareImage' });
  const estAgent = agent.public_role === 'agent';
  return {
    surtitre: estAgent ? t('agent') : t('owner'),
    principal: estAgent ? agent.full_name : nomAbrege(agent.first_name, agent.last_name, agent.full_name),
    lieu: lieuDe(estAgent ? agent.agency?.name : null, agent.city),
    detail: await resumeDuProfil(locale, agent.portfolio_count, agent.reviews),
    vignette: agent.avatar_url,
  };
}
