import type { Locale } from '@/i18n/config';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';

import { type CaseDeLIndice, type ColonneDeLIndice, dateDeLaPeriode, idDeCase } from './indice';

/**
 * TCK-3032 — ce que l'indice AFFICHE d'une case, dans la locale de la page : libellés de colonne, montants,
 * période, et la phrase de citation. Tout est construit côté serveur ; le bouton « Copier la citation »
 * reçoit la MÊME chaîne que le paragraphe affiché (AC4), jamais une seconde construction.
 */

/** Un traducteur de l'espace `priceIndex` (`getTranslations('priceIndex')`). */
export type TraducteurDeLIndice = (cle: string, valeurs?: Record<string, string | number>) => string;

/** « novembre 2026 », « November 2026 ». Une période illisible rend la chaîne telle quelle. */
export function libelleDePeriode(periode: string, locale: Locale): string {
  const date = dateDeLaPeriode(periode);
  if (!date) return periode;
  return formatDate(date, locale, { dateStyle: undefined, month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** Le montant d'une case, en F CFA, sans décimale, aux groupes de la locale. */
export function montant(valeur: number, locale: Locale): string {
  return formatCurrency(Math.round(valeur), locale);
}

/** La fourchette Q1–Q3, en notation compacte (« 480 k – 650 k »). */
export function fourchette(c: Pick<CaseDeLIndice, 'q1' | 'q3'>, locale: Locale): string {
  const court = (v: number) => formatNumber(Math.round(v), locale, { notation: 'compact', maximumFractionDigits: 1 });
  return `${court(c.q1)}–${court(c.q3)}`;
}

/** Le libellé d'une colonne : « Appartement ou studio, 2 chambres », « Chambre », « Maison ou villa, toutes tailles ». */
export function libelleDeColonne(col: Pick<ColonneDeLIndice, 'type' | 'chambres'>, t: TraducteurDeLIndice): string {
  const type = t(`column.type.${col.type}`);
  if (col.chambres === null) return col.type === 'apartment' || col.type === 'house' ? t('column.all', { type }) : type;
  if (col.chambres >= 4) return t('column.bedroomsPlus', { type });
  return t('column.bedrooms', { type, count: col.chambres });
}

/** Le nom du lieu dans une phrase : « Mermoz (Dakar) », « Dakar ». */
export function lieuDeLaPhrase(c: CaseDeLIndice, t: TraducteurDeLIndice): string {
  return c.place.type === 'neighborhood' && c.place.city
    ? t('cite.neighbourhood', { place: c.place.name, city: c.place.city.name })
    : c.place.name;
}

/** La phrase de citation d'une case PUBLIÉE (l'appelant ne lui passe que celles de `casesPubliees`). */
export function phraseDeCitation(c: CaseDeLIndice, t: TraducteurDeLIndice, locale: Locale): string {
  const sujetNu = t(`cite.subject.${c.type_group}`);
  const subject =
    c.bedrooms === null
      ? sujetNu
      : c.bedrooms >= 4
        ? t('cite.bedroomsPlus', { subject: sujetNu })
        : t('cite.bedrooms', { subject: sujetNu, count: c.bedrooms });
  return t(c.metric === 'price_per_sqm' ? 'cite.sale' : 'cite.rent', {
    period: libelleDePeriode(c.period, locale),
    subject,
    place: lieuDeLaPhrase(c, t),
    amount: montant(c.median, locale),
    count: c.sample_size,
  });
}

/** Une citation prête pour le bloc « Citer ce chiffre » : l'option du choix et la phrase. */
export type CitationDeCase = { readonly id: string; readonly libelle: string; readonly phrase: string };

export function citationsDe(cases: readonly CaseDeLIndice[], t: TraducteurDeLIndice, locale: Locale): readonly CitationDeCase[] {
  return cases.map((c) => ({
    id: idDeCase(c),
    libelle: `${lieuDeLaPhrase(c, t)} · ${libelleDeColonne({ type: c.type_group, chambres: c.bedrooms }, t)} · ${t(`contracts.${c.contract}`)}`,
    phrase: phraseDeCitation(c, t, locale),
  }));
}
