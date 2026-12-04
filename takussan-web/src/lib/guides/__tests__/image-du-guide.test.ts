// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

/**
 * TCK-3029 — l'image de partage d'un guide, rendue par le générateur de TCK-3023. Environnement
 * `node` : Satori et resvg ne tournent pas sous jsdom.
 *
 * ⚠ `imageDePartage` se replie EN SILENCE sur l'image du site (PNG) à la moindre erreur de rendu :
 * c'est le type de contenu (JPEG) qui prouve que la carte du guide a bien été rendue.
 */

vi.mock('next-intl/server', async () => {
  const en = (await import('@/messages/en.json')).default as Record<string, unknown>;
  const resous = (chemin: string): unknown =>
    chemin.split('.').reduce<unknown>((n, c) => (n && typeof n === 'object' ? (n as Record<string, unknown>)[c] : undefined), en);
  return {
    getTranslations: async ({ namespace }: { namespace: string }) => (cle: string, valeurs?: Record<string, unknown>) =>
      String(resous(`${namespace}.${cle}`) ?? cle).replace(/\{(\w+)\}/g, (_, k: string) => String(valeurs?.[k] ?? '')),
    getFormatter: async () => ({ dateTime: (d: Date) => d.toISOString().slice(0, 10) }),
  };
});

describe('l’image de partage d’un guide', () => {
  it('rend la carte du guide (JPEG) ; un guide introuvable rend l’image du site (PNG)', async () => {
    const { default: Image, contentType } = await import('@/app/[locale]/(public)/guides/[slug]/opengraph-image');
    expect(contentType).toBe('image/jpeg');

    const carte = await Image({ params: Promise.resolve({ locale: 'en', slug: 'louer-a-dakar' }) });
    expect(carte.headers.get('content-type')).toBe('image/jpeg');

    const repli = await Image({ params: Promise.resolve({ locale: 'wo', slug: 'louer-a-dakar' }) });
    expect(repli.headers.get('content-type')).toBe('image/png');
  }, 20_000);
});
