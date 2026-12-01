import { getTranslations } from 'next-intl/server';

import type { Locale } from '@/i18n/config';
import { casesPubliees, estLangueDeLIndice } from '@/lib/indice/indice';
import { libelleDePeriode } from '@/lib/indice/presentation';
import { lireIndice } from '@/lib/queries/indice';

import { type CarteDePartage, imageDePartage } from './image-de-partage';

/**
 * TCK-3032 (générateur de TCK-3023) — la carte de partage de l'indice : « Indice des prix », la période du
 * dernier instantané quand une case est publiée, la licence. AUCUN chiffre : une carte partagée vit plus
 * longtemps que l'instantané qu'elle montrerait. Langue sans indice (`wo`) → l'image du site.
 */
export async function carteDeLIndice(locale: Locale): Promise<CarteDePartage> {
  const t = await getTranslations({ locale, namespace: 'priceIndex' });
  const resultat = await lireIndice(null);
  const reponse = resultat.etat === 'trouve' ? resultat.reponse : null;
  const periode = casesPubliees(reponse).length > 0 && reponse?.meta.period ? libelleDePeriode(reponse.meta.period, locale) : null;
  return {
    surtitre: t('share.kicker'),
    principal: t('share.title'),
    lieu: periode ? t('share.detail', { period: periode }) : t('share.detailEmpty'),
    detail: t('share.licence'),
  };
}

export async function imageDeLIndice({ params }: { readonly params: Promise<{ locale: string }> }): Promise<Response> {
  const { locale } = await params;
  if (!estLangueDeLIndice(locale)) return imageDePartage(null);
  return imageDePartage(await carteDeLIndice(locale as Locale));
}
