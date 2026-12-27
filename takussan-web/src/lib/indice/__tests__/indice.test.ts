import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';

import en from '@/messages/en.json';
import fr from '@/messages/fr.json';

import { casesPubliees, colonnesDe, estCheminDeLIndice, estLangueDeLIndice } from '../indice';
import { citationsDe, libelleDeColonne, libelleDePeriode, montant, phraseDeCitation, type TraducteurDeLIndice } from '../presentation';
import { META, PUBLIEE_DAKAR, PUBLIEE_MERMOZ, PUBLIEE_VENTE, REPONSE, SOUS_LE_SEUIL } from './fixtures';

const tr = (locale: 'fr' | 'en') =>
  createTranslator({ locale, messages: locale === 'fr' ? fr : en, namespace: 'priceIndex' }) as unknown as TraducteurDeLIndice;

/** Les espaces insécables du formatage (groupes, devise) ramenés à l'espace simple pour comparer une phrase. */
const lisible = (s: string) => s.replace(/\s/gu, ' ');

describe('TCK-3032 — le filtre de publication du front (casesPubliees)', () => {
  it('ne garde que les cases au seuil de l’API : jamais une case sous le seuil, même servie par erreur', () => {
    const cases = casesPubliees(REPONSE);
    expect(cases).toEqual([PUBLIEE_DAKAR, PUBLIEE_MERMOZ, PUBLIEE_VENTE]);
    expect(cases).not.toContain(SOUS_LE_SEUIL);
  });

  it('lit le seuil de l’API, pas un nombre recopié ; un seuil absent ne laisse rien passer', () => {
    expect(casesPubliees({ ...REPONSE, meta: { ...META, threshold: 30 } })).toEqual([PUBLIEE_DAKAR]);
    expect(casesPubliees({ ...REPONSE, meta: { ...META, threshold: undefined as unknown as number } })).toEqual([]);
    expect(casesPubliees(null)).toEqual([]);
  });
});

describe('TCK-3032 — colonnes, chemins et langues', () => {
  it('les colonnes sont dérivées des cases publiées (toutes tailles d’abord, puis 1 → 4)', () => {
    const cols = colonnesDe([PUBLIEE_MERMOZ, PUBLIEE_DAKAR, { ...PUBLIEE_MERMOZ, bedrooms: 1 }, { ...PUBLIEE_MERMOZ, type_group: 'room', bedrooms: null }]);
    expect(cols.map((c) => c.cle)).toEqual(['apartment:-', 'apartment:1', 'apartment:2', 'room:-']);
    const t = tr('fr');
    expect(cols.map((c) => libelleDeColonne(c, t))).toEqual(['Appartement ou studio, toutes tailles', 'Appartement ou studio, 1 chambre', 'Appartement ou studio, 2 chambres', 'Chambre']);
    expect(libelleDeColonne({ type: 'house', chambres: 4 }, t)).toBe('Maison ou villa, 4 chambres et +');
  });

  it('le chemin de l’indice est ancré sur le segment ; seules fr et en servent l’indice', () => {
    expect(estCheminDeLIndice('/price-index')).toBe(true);
    expect(estCheminDeLIndice('/price-index/method')).toBe(true);
    expect(estCheminDeLIndice('/price-indexx')).toBe(false);
    expect(estCheminDeLIndice('/price-index-2')).toBe(false);
    expect(['fr', 'en', 'wo'].map(estLangueDeLIndice)).toEqual([true, true, false]);
  });
});

describe('TCK-3032 · AC4 — la phrase de citation, dans la locale de la page', () => {
  it('fr : période, type, lieu (ville), montant XOF sans décimale, échantillon, licence', () => {
    expect(lisible(phraseDeCitation(PUBLIEE_MERMOZ, tr('fr'), 'fr'))).toBe(
      `Indice Takussan, novembre 2026 : loyer mensuel médian demandé pour un appartement de 2 chambres à Mermoz (Dakar), 550 000 F CFA, sur 21 annonces. Licence CC BY 4.0.`,
    );
    expect(lisible(phraseDeCitation(PUBLIEE_VENTE, tr('fr'), 'fr'))).toBe(
      `Indice Takussan, novembre 2026 : prix médian demandé au m² pour un terrain à Mermoz (Dakar), 125 000 F CFA, sur 12 annonces. Licence CC BY 4.0.`,
    );
    expect(lisible(phraseDeCitation(PUBLIEE_DAKAR, tr('fr'), 'fr'))).toContain('pour un appartement à Dakar, 400');
  });

  it('en : la même case, en anglais, aux séparateurs anglais', () => {
    expect(lisible(phraseDeCitation(PUBLIEE_MERMOZ, tr('en'), 'en'))).toBe(
      'Takussan index, November 2026: median asking monthly rent for an apartment with 2 bedrooms in Mermoz (Dakar), 550,000 F CFA, based on 21 listings. Licence CC BY 4.0.',
    );
    expect(libelleDePeriode('2026-01', 'en')).toBe('January 2026');
    // XOF sans décimale ; groupes de milliers en U+00A0 en français (TCK-2714), virgule en anglais.
    expect(montant(1234567.4, 'fr')).toMatch(/^1\u00a0234\u00a0567\sF CFA$/u);
    expect(montant(1234567.4, 'en')).toMatch(/^1,234,567\sF CFA$/u);
  });

  it('une citation par case publiée, aucune pour une case sous le seuil', () => {
    const citations = citationsDe(casesPubliees(REPONSE), tr('fr'), 'fr');
    expect(citations).toHaveLength(3);
    expect(citations.some((c) => c.phrase.includes('987') || c.phrase.includes('sur 7 annonces'))).toBe(false);
  });
});
