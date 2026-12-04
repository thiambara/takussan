// @vitest-environment node
/**
 * TCK-3023 — l'image de partage d'un agent.
 *
 * Le fichier `opengraph-image.tsx` de ce segment rend une carte JPEG 1200 × 630 (photo, nom — abrégé pour un propriétaire —, agence, biens, note) ; introuvable ou API en
 * panne → l'image du site, en 200. Les métadonnées (`og:locale`, aucune image nommée) sont gardées par `page.server.test.tsx`.
 */
import { createTranslator } from 'next-intl';
import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import fr from '@/messages/fr.json';
import { TIMEZONE } from '@/i18n/config';
import type { AgentDto, ResultatFicheAgent } from '@/lib/queries/public-agent';

const lecture = vi.fn<(slug: string, locale: string) => Promise<ResultatFicheAgent>>();

vi.mock('@/lib/queries/public-agent', () => ({ getAgent: (slug: string, locale: string) => lecture(slug, locale) }));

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
  slug: 'awa-ndiaye',
  public_role: 'agent',
  full_name: 'Awa Ndiaye',
  bio: null,
  city: 'Dakar',
  avatar_url: null,
  agency: null,
  portfolio_count: 3,
} as unknown as AgentDto;

const params = (slug: string) => ({ params: Promise.resolve({ locale: 'fr', slug }) });

async function format(reponse: Response) {
  const meta = await sharp(Buffer.from(await reponse.arrayBuffer())).metadata();
  return { format: meta.format, width: meta.width, height: meta.height };
}

beforeEach(() => lecture.mockReset());

describe('opengraph-image d’un agent (TCK-3023)', () => {
  it('rend une carte JPEG 1200 × 630, lue pour ce slug et cette langue', async () => {
    const { default: Image, size, contentType } = await import('../opengraph-image');
    expect(size).toEqual({ width: 1200, height: 630 });
    expect(contentType).toBe('image/jpeg');
    lecture.mockResolvedValue({ etat: 'trouve', agent: ENTITE });
    const reponse = await Image(params('awa-ndiaye'));
    expect(lecture).toHaveBeenCalledWith('awa-ndiaye', 'fr');
    expect(await format(reponse)).toEqual({ format: 'jpeg', width: 1200, height: 630 });
  });

  it.each([['indisponible' as const], ['introuvable' as const]])('%s : l’image du site, en 200', async (etat) => {
    const { default: Image } = await import('../opengraph-image');
    lecture.mockResolvedValue({ etat });
    const reponse = await Image(params('awa-ndiaye'));
    expect(reponse.status).toBe(200);
    expect(await format(reponse)).toEqual({ format: 'png', width: 1200, height: 630 });
  });

});
