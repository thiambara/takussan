// @vitest-environment node
/**
 * TCK-3023 · AC2 — ce que l'image de partage écrit est ce que la fiche affiche, dans la langue de l'URL.
 *
 * Le prix de la fiche est rendu par `PropertyPrice` : `formatMontant(price, currency ?? 'XOF')`, puis
 * « / <période courte> » d'une location (`property.rentPeriodsShort`). La carte doit produire la même chaîne.
 * Les traductions sont les VRAIS dictionnaires, par `createTranslator`, pour la locale passée en argument.
 */
import { createTranslator } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import en from '@/messages/en.json';
import fr from '@/messages/fr.json';
import wo from '@/messages/wo.json';
import { TIMEZONE } from '@/i18n/config';
import { formatMontant } from '@/lib/format/currency';
import type { AgencyDto } from '@/lib/queries/public-agency';
import type { AgentDto } from '@/lib/queries/public-agent';
import type { PropertyDetail } from '@/types/property';

import { carteDAgence, carteDAgent, carteDeBien } from '../cartes-de-partage';
import { LOCALE_OPEN_GRAPH } from '../locale-open-graph';

const DICTIONNAIRES = { fr, en, wo } as const;

vi.mock('next-intl/server', () => ({
  // La locale vient de l'ARGUMENT, jamais de la requête : un mock qui l'ignorerait masquerait l'AC2.
  getTranslations: async ({ locale, namespace }: { locale: keyof typeof DICTIONNAIRES; namespace: string }) =>
    createTranslator({ locale, messages: DICTIONNAIRES[locale] as never, namespace: namespace as never, timeZone: TIMEZONE }),
}));

const BIEN = {
  title: 'Appartement lumineux à Mermoz',
  price: 350000,
  currency: 'XOF',
  contract_type: 'rent',
  rent_period: 'monthly',
  location: { quarter: 'Mermoz', city: 'Dakar' },
  main_photo_url: 'https://media.takussan.com/p/1/preview.webp',
} as unknown as PropertyDetail;

describe('carteDeBien (TCK-3023 · AC2)', () => {
  it('fr : le prix de la fiche, sa période, le contrat, le quartier et la ville', async () => {
    const carte = await carteDeBien(BIEN, 'fr');
    expect(carte.principal).toBe(formatMontant(350000, 'XOF'));
    // Les groupes de milliers sont des espaces insécables (TCK-2714) : on compare la forme lisible.
    expect(carte.principal.replace(/\s/g, ' ')).toBe('350 000 F CFA');
    expect(carte.complement).toBe('/ mois');
    expect(carte.surtitre).toBe('En location');
    expect(carte.lieu).toBe('Mermoz · Dakar');
    expect(carte.detail).toBe(BIEN.title);
    expect(carte.photo).toBe(BIEN.main_photo_url);
  });

  it('en : les libellés suivent la langue de l’URL, le montant reste celui de la fiche', async () => {
    const carte = await carteDeBien(BIEN, 'en');
    expect(carte.principal).toBe(formatMontant(350000, 'XOF'));
    expect(carte.complement).toBe('/ month');
    expect(carte.surtitre).toBe('For rent');
  });

  it('une vente n’a pas de période ; un lieu manquant ne s’invente pas', async () => {
    const vente = { ...BIEN, contract_type: 'sale', rent_period: null, location: { quarter: null, city: 'Thiès' } };
    const carte = await carteDeBien(vente as PropertyDetail, 'fr');
    expect(carte.complement).toBeNull();
    expect(carte.surtitre).toBe('En vente');
    expect(carte.lieu).toBe('Thiès');
  });
});

describe('cartes des profils (TCK-3023)', () => {
  const AGENCE = {
    name: 'Dakar Immo Conseil',
    city: 'Dakar',
    logo_url: 'https://media.takussan.com/a/logo.png',
    portfolio_count: 24,
    reviews: { average: 4.75, count: 12, recent: [] },
  } as unknown as AgencyDto;

  it('agence : nom, ville, biens et note, logo en vignette', async () => {
    expect(await carteDAgence(AGENCE, 'fr')).toEqual({
      surtitre: 'Agence immobilière',
      principal: 'Dakar Immo Conseil',
      lieu: 'Dakar',
      detail: '24 biens · Note 4,8/5 (12 avis)',
      vignette: AGENCE.logo_url,
    });
    expect((await carteDAgence(AGENCE, 'en')).detail).toBe('24 listings · Rated 4.8/5 (12 reviews)');
  });

  it('sans avis, pas de note', async () => {
    const carte = await carteDAgence({ ...AGENCE, reviews: { average: null, count: 0, recent: [] } }, 'fr');
    expect(carte.detail).toBe('24 biens');
  });

  const AGENT = {
    public_role: 'agent',
    full_name: 'Awa Ndiaye',
    first_name: 'Awa',
    last_name: 'Ndiaye',
    city: 'Dakar',
    avatar_url: 'https://media.takussan.com/u/awa.jpg',
    agency: { id: 1, name: 'Teranga Immo', slug: 'teranga' },
    portfolio_count: 1,
    reviews: { average: 5, count: 1, recent: [] },
  } as unknown as AgentDto;

  it('agent : nom complet, agence et ville', async () => {
    expect(await carteDAgent(AGENT, 'fr')).toMatchObject({
      surtitre: 'Agent immobilier',
      principal: 'Awa Ndiaye',
      lieu: 'Teranga Immo · Dakar',
      detail: '1 bien · Note 5/5 (1 avis)',
      vignette: AGENT.avatar_url,
    });
  });

  it('propriétaire : le nom reste abrégé (TCK-2523), sans agence', async () => {
    const carte = await carteDAgent({ ...AGENT, public_role: 'owner', full_name: 'Sokhna Gueye', first_name: 'Sokhna', last_name: 'Gueye' }, 'fr');
    expect(carte.principal).toBe('Sokhna G.');
    expect(carte.surtitre).toBe('Propriétaire');
    expect(carte.lieu).toBe('Dakar');
  });
});

describe('LOCALE_OPEN_GRAPH', () => {
  it('une valeur par langue servie', () => {
    expect(LOCALE_OPEN_GRAPH).toEqual({ fr: 'fr_SN', en: 'en_US', wo: 'wo_SN' });
  });
});
