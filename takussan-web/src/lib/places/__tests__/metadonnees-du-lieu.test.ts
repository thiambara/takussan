import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTranslator } from 'next-intl';

import { TIMEZONE, type Locale } from '@/i18n/config';
import en from '@/messages/en.json';
import fr from '@/messages/fr.json';
import wo from '@/messages/wo.json';
import { doublerLApi } from '@/test/api-simulee';

import type { LieuDto } from '../lieux';
import { TEXTE, compteurs, mermoz } from './fixtures';

/**
 * TCK-3132 (P256.06) — la description d'une page de contrat ou de type dit son titre et son compte. Le traducteur est
 * le vrai (`createTranslator`) : `mockTraductionsServeur` rend le gabarit ICU brut, pluriel compris.
 */
const MESSAGES = { fr, en, wo };
let langue: Locale = 'fr';
vi.mock('next-intl/server', () => ({
  getLocale: async () => langue,
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: langue, messages: MESSAGES[langue] as never, namespace: namespace as never, timeZone: TIMEZONE }),
}));

const { metadonneesDuLieu } = await import('../metadonnees-du-lieu');

const api = doublerLApi();
beforeEach(() => {
  api.sur('GET', '/api/public/properties/search', { data: [], meta: { current_page: 1, last_page: 1, per_page: 24, total: 0 } });
});

async function description(locale: Locale, lieu: LieuDto, ...reste: string[]) {
  langue = locale;
  api.sur('GET', '/api/public/places/dakar/mermoz', { data: lieu });
  const [s2, s3] = reste;
  const m = await metadonneesDuLieu({ params: Promise.resolve({ locale, city: 'dakar', s1: 'mermoz', ...(s2 ? { s2 } : {}), ...(s3 ? { s3 } : {}) }) });
  expect(m.openGraph?.description).toBe(m.description);
  return { titre: m.titre, description: m.description };
}

describe('TCK-3132 — la description d’une page de contrat ou de type', () => {
  it('fr : le titre et le compte, au pluriel et au singulier', async () => {
    expect((await description('fr', mermoz({ counts: compteurs(7) }), 'rent')).description).toBe('Locations à Mermoz, Dakar : 7 annonces en ligne.');
    expect((await description('fr', mermoz({ counts: compteurs(7) }), 'rent', 'apartment')).description).toBe('Appartements à louer à Mermoz, Dakar : 7 annonces en ligne.');
    expect((await description('fr', mermoz({ counts: compteurs(1) }), 'rent')).description).toBe('Locations à Mermoz, Dakar : 1 annonce en ligne.');
  });

  it('en : le texte anglais ; wo : le texte français, singulier compris (wolof en pause)', async () => {
    const anglais = await description('en', mermoz({ counts: compteurs(7) }), 'rent');
    expect(anglais.description).toBe(`${anglais.titre}: 7 listings online.`);
    expect((await description('en', mermoz({ counts: compteurs(1) }), 'rent')).description).toBe(`${anglais.titre}: 1 listing online.`);

    const wolof = await description('wo', mermoz({ counts: compteurs(7) }), 'rent');
    expect(wolof.description).toBe(`${wolof.titre} : 7 annonces en ligne.`);
    expect((await description('wo', mermoz({ counts: compteurs(1) }), 'rent')).description).toBe(`${wolof.titre} : 1 annonce en ligne.`);
  });

  it('à zéro annonce, et sur la page du lieu : la description d’avant', async () => {
    expect((await description('fr', mermoz({ counts: compteurs(7) }), 'short-stay')).description).toBe(
      'Le guide de Mermoz, Dakar : prix, quartiers et agences actives.',
    );
    expect((await description('fr', mermoz({ text: null, counts: compteurs(4, 1) }))).description).toBe(
      '5 annonces en ligne à Mermoz, Dakar : prix, quartiers et agences actives.',
    );
    expect((await description('fr', mermoz({ counts: compteurs(4, 1) }))).description).toBe(TEXTE.intro);
  });
});
