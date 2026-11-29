// @vitest-environment node
/**
 * TCK-3023 — l'image de partage d'une agence.
 *
 * Le fichier `opengraph-image.tsx` de ce segment rend une carte JPEG 1200 × 630 (logo, nom, ville, biens, note) ; introuvable ou API en
 * panne → l'image du site, en 200. Les métadonnées (`og:locale`, aucune image nommée) sont gardées par `page.server.test.tsx`.
 */
import { createTranslator } from 'next-intl';
import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import fr from '@/messages/fr.json';
import { TIMEZONE } from '@/i18n/config';
import type { AgencyDto, ResultatFicheAgence } from '@/lib/queries/public-agency';

const lecture = vi.fn<(slug: string, locale: string) => Promise<ResultatFicheAgence>>();

vi.mock('@/lib/queries/public-agency', () => ({ getAgency: (slug: string, locale: string) => lecture(slug, locale) }));

vi.mock('next-intl/server', () => ({
  getLocale: async () => 'fr',
  getTranslations: async (arg?: string | { locale: string; namespace: string }) =>
    createTranslator({
      locale: 'fr',
      messages: fr as never,
      namespace: (typeof arg === 'object' ? arg.namespace : arg) as never,
      timeZone: TIMEZONE,
    }),
}));

const ENTITE = {
  slug: 'dakar-immo',
  name: 'Dakar Immo Conseil',
  description: null,
  city: 'Dakar',
  logo_url: null,
  portfolio_count: 24,
  reviews: { average: 4.8, count: 12, recent: [] },
} as unknown as AgencyDto;

const params = (slug: string) => ({ params: Promise.resolve({ locale: 'fr', slug }) });

async function format(reponse: Response) {
  const meta = await sharp(Buffer.from(await reponse.arrayBuffer())).metadata();
  return { format: meta.format, width: meta.width, height: meta.height };
}

beforeEach(() => lecture.mockReset());

describe('opengraph-image d’une agence (TCK-3023)', () => {
  it('rend une carte JPEG 1200 × 630, lue pour ce slug et cette langue', async () => {
    const { default: Image, size, contentType } = await import('../opengraph-image');
    expect(size).toEqual({ width: 1200, height: 630 });
    expect(contentType).toBe('image/jpeg');
    lecture.mockResolvedValue({ etat: 'trouve', agence: ENTITE });
    const reponse = await Image(params('dakar-immo'));
    expect(lecture).toHaveBeenCalledWith('dakar-immo', 'fr');
    expect(await format(reponse)).toEqual({ format: 'jpeg', width: 1200, height: 630 });
  });

  it.each([['indisponible' as const], ['introuvable' as const]])('%s : l’image du site, en 200', async (etat) => {
    const { default: Image } = await import('../opengraph-image');
    lecture.mockResolvedValue({ etat });
    const reponse = await Image(params('dakar-immo'));
    expect(reponse.status).toBe(200);
    expect(await format(reponse)).toEqual({ format: 'png', width: 1200, height: 630 });
  });

});
