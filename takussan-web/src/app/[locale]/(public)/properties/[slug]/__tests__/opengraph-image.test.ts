// @vitest-environment node
/**
 * TCK-3023 — l'image de partage d'une fiche.
 *
 * - AC1 : `/fr/properties/<slug>` a une image propre à ce bien, en 1200 × 630 — le fichier `opengraph-image.tsx`
 *   de ce segment, que Next pose en `og:image` à la place de celle du site, et que `generateMetadata` ne
 *   court-circuite plus par la photo brute (gardé par `page.server.test.tsx`).
 * - AC3 : API coupée (ou bien introuvable) → l'image du site, en 200, jamais une erreur.
 *
 * Environnement `node` : Satori et resvg rendent réellement l'image. La lecture du bien est doublée au niveau de
 * `getProperty` (la même que la page) ; aucune photo n'est servie, la carte part donc sans photo.
 */
import { createTranslator } from 'next-intl';
import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import en from '@/messages/en.json';
import fr from '@/messages/fr.json';
import { TIMEZONE } from '@/i18n/config';
import type { ResultatFichePublique } from '@/lib/queries/public-property';
import type { PropertyDetail } from '@/types/property';

const getPropertyMock = vi.fn<(slug: string, locale: string) => Promise<ResultatFichePublique>>();

vi.mock('@/lib/queries/public-property', () => ({
  getProperty: (slug: string, locale: string) => getPropertyMock(slug, locale),
  getEtatDuBien: async () => null,
  getBiensSimilaires: async () => null,
}));

vi.mock('next-intl/server', () => {
  const dictionnaires = { fr, en } as Record<string, unknown>;
  return {
    getLocale: async () => 'fr',
    getTranslations: async (arg?: string | { locale: string; namespace: string }) => {
      const { locale, namespace } = typeof arg === 'object' ? arg : { locale: 'fr', namespace: arg };
      return createTranslator({ locale, messages: dictionnaires[locale] as never, namespace: namespace as never, timeZone: TIMEZONE });
    },
  };
});

const bien = (price: number) =>
  ({
    title: 'Appartement à Mermoz',
    description: 'Trois pièces.',
    type: 'apartment',
    price,
    currency: 'XOF',
    contract_type: 'rent',
    rent_period: 'monthly',
    location: { quarter: 'Mermoz', city: 'Dakar' },
    main_photo_url: null,
  }) as unknown as PropertyDetail;

const params = (slug: string, locale = 'fr') => ({ params: Promise.resolve({ locale, slug }) });

async function lire(reponse: Response) {
  const octets = Buffer.from(await reponse.arrayBuffer());
  const meta = await sharp(octets).metadata();
  return { octets, format: meta.format, width: meta.width, height: meta.height };
}

beforeEach(() => {
  getPropertyMock.mockReset();
});

describe('opengraph-image de la fiche (TCK-3023)', () => {
  it('AC1 — déclare 1200 × 630 et rend une carte JPEG propre au bien, lue pour CE slug et CETTE langue', async () => {
    const mod = await import('../opengraph-image');
    expect(mod.size).toEqual({ width: 1200, height: 630 });
    expect(mod.contentType).toBe('image/jpeg');

    getPropertyMock.mockResolvedValue({ etat: 'trouve', bien: bien(350000) });
    const reponse = await mod.default(params('appartement-mermoz-AbC123'));
    expect(getPropertyMock).toHaveBeenCalledWith('appartement-mermoz-AbC123', 'fr');
    expect(reponse.headers.get('content-type')).toBe('image/jpeg');
    const carte = await lire(reponse);
    expect(carte).toMatchObject({ format: 'jpeg', width: 1200, height: 630 });

    // Propre au bien : un autre prix, une autre image ; une autre langue, une autre image.
    getPropertyMock.mockResolvedValue({ etat: 'trouve', bien: bien(90000) });
    const autre = await lire(await mod.default(params('autre-XyZ789')));
    expect(autre.octets.equals(carte.octets)).toBe(false);

    getPropertyMock.mockResolvedValue({ etat: 'trouve', bien: bien(350000) });
    const anglais = await lire(await mod.default(params('appartement-mermoz-AbC123', 'en')));
    expect(getPropertyMock).toHaveBeenLastCalledWith('appartement-mermoz-AbC123', 'en');
    expect(anglais.octets.equals(carte.octets)).toBe(false);
  });

  it.each([['indisponible' as const], ['introuvable' as const]])(
    'AC3 — %s : l’image du site, en 200, jamais une erreur',
    async (etat) => {
      const { default: Image } = await import('../opengraph-image');
      getPropertyMock.mockResolvedValue({ etat });
      const reponse = await Image(params('appartement-mermoz-AbC123'));
      expect(reponse.status).toBe(200);
      expect(reponse.headers.get('content-type')).toBe('image/png');
      expect(await lire(reponse)).toMatchObject({ format: 'png', width: 1200, height: 630 });
    },
  );
});
