import { getFormatter, getTranslations } from 'next-intl/server';

import type { CarteDePartage } from '@/lib/partage/image-de-partage';

import type { Guide } from './contenu';

/**
 * L'image de partage d'un guide — TCK-3029, sur le générateur de TCK-3023. Pas de prix ni de photo :
 * le thème en grand, le titre, puis la date, précédée de la signature si le guide est relu
 * (« Relu par … · 10 janvier 2027 », la date de la relecture). Le
 * titre va sur la ligne du lieu (50 px, sur plusieurs lignes) : la ligne principale (92 px) ne tient
 * qu'un mot ou deux.
 */
export async function carteDeGuide(guide: Guide): Promise<CarteDePartage> {
  const t = await getTranslations({ locale: guide.langue, namespace: 'guides' });
  const format = await getFormatter({ locale: guide.langue });
  const date = format.dateTime(new Date(`${guide.reviewedOn ?? guide.updated}T12:00:00Z`), { dateStyle: 'long', timeZone: 'Africa/Dakar' });
  return {
    surtitre: t('share.kicker'),
    principal: t(`themes.${guide.theme}`),
    lieu: guide.title,
    detail: guide.reviewedOn === null ? date : `${t('signature.reviewedBy', { nom: guide.reviewedBy })} · ${date}`,
  };
}
