import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

import { withIntl } from '@/test/intl';
import type { PropertyPhoto } from '@/types/property';

/**
 * TCK-3019 (ADR-0141, AC3) — **la première photo de la mosaïque est préchargée au bureau, en priorité
 * haute, et au bureau seulement.**
 *
 * La mosaïque est montée dans un `hidden md:block` (`PropertyDetailContent`), à côté de la galerie
 * du téléphone (`md:hidden`, `priority`, TCK-1088). Un `priority` ici redoublerait le préchargement
 * sur téléphone ; un `loading="eager"` ferait télécharger la photo par un téléphone qui ne l'affiche
 * pas. D'où un préchargement borné par `media` au seuil `md` : le `<link rel="preload">` du `<head>`
 * ne part qu'à partir de 768 px, avec le `srcset` et les `sizes` de la tuile — l'image affichée
 * reprend la même réponse.
 */
const preload = vi.hoisted(() => vi.fn());
vi.mock('react-dom', async (original) => ({ ...(await original<typeof import('react-dom')>()), preload }));

import { PropertyGalleryMosaic } from '../PropertyGalleryMosaic';

const photo = (id: number): PropertyPhoto =>
  ({ id, thumbnail: `/t${id}.webp`, preview: `/p${id}.webp`, full: `/f${id}.webp`, original: `/o${id}.webp` }) as PropertyPhoto;

afterEach(() => {
  preload.mockReset();
});

describe('la mosaïque du bureau précharge sa première photo', () => {
  it.each([1, 2, 3, 4, 5, 6])('%i photo(s) : un préchargement, la photo 1, priorité haute, au-delà de md', (n) => {
    const photos = Array.from({ length: n }, (_, i) => photo(i + 1));
    const { container } = render(withIntl(<PropertyGalleryMosaic photos={photos} title="Villa" onOpenLightbox={vi.fn()} />));

    const images = preload.mock.calls.filter(([, options]) => options?.as === 'image');
    expect(images).toHaveLength(1);
    const [href, options] = images[0]!;
    expect(String(href)).toContain(encodeURIComponent('/f1.webp'));
    expect(options).toMatchObject({ as: 'image', fetchPriority: 'high', media: '(min-width: 768px)' });

    // Le préchargement décrit EXACTEMENT l'image affichée : même `srcset`, mêmes `sizes`.
    const premiere = container.querySelector('img');
    expect(premiere?.getAttribute('srcset')).toBe(options.imageSrcSet);
    expect(premiere?.getAttribute('sizes')).toBe(options.imageSizes);
  });

  it('sans photo, rien à précharger', () => {
    render(withIntl(<PropertyGalleryMosaic photos={[]} title="Villa" onOpenLightbox={vi.fn()} />));
    expect(preload).not.toHaveBeenCalled();
  });
});
