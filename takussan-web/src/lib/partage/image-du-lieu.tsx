import { getTranslations } from 'next-intl/server';

import { isLocale } from '@/i18n/config';
import { CLE_DE_CONTRAT, cleDuTitre, nomDuLieu } from '@/lib/places/lieux';
import { type ParamsDuLieu, chargerPageDuLieu } from '@/lib/places/page-du-lieu';

import { type CarteDePartage, imageDePartage } from './image-de-partage';

/**
 * TCK-3028 (TCK-3023) — l'image de partage d'une page de lieu : le titre de la page (« Appartements à louer à
 * Mermoz »), le lieu, le nombre d'annonces de l'API, la photo du quartier (ADR-0109). Même lecture que la page
 * (`chargerPageDuLieu`, page 1) ; lieu introuvable, fusionné ou API en panne → l'image du site.
 */
export async function imageDuLieu({ params }: { readonly params: Promise<ParamsDuLieu> }): Promise<Response> {
  const p = await params;
  const locale = p.locale && isLocale(p.locale) ? p.locale : 'fr';
  const donnees = await chargerPageDuLieu(p.city, p.s1 ?? '', p.s2 ?? '', p.s3 ?? '', 1, locale);
  if (donnees.etat !== 'trouve') return imageDePartage(null);

  const t = await getTranslations({ locale, namespace: 'places' });
  const { lieu, demande, compte } = donnees;
  const carte: CarteDePartage = {
    surtitre: demande.contrat
      ? t(`contracts.${CLE_DE_CONTRAT[demande.contrat]}`)
      : lieu.type === 'city'
        ? t('kicker.city', { region: lieu.region.name })
        : t('kicker.neighbourhood', { city: lieu.city?.name ?? '' }),
    principal: demande.contrat ? t(cleDuTitre(demande.contrat, demande.type), { place: lieu.name }) : lieu.name,
    lieu: nomDuLieu(lieu, true),
    detail: compte > 0 ? t('listings.count', { count: compte }) : null,
    photo: lieu.photo,
  };
  return imageDePartage(carte);
}
