/**
 * TCK-3905 (P337.01) — le nom posé par un écran tient quand le titre des métadonnées arrive après lui. `mountHoistable` de
 * React insère le sien devant le premier `<title>` de `<head>` : `titreDeNext` fait de même.
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { useTitreDeLOnglet } from '../useTitreDeLOnglet';

const titreDeNext = async (texte: string) => {
  const balise = document.createElement('title');
  balise.textContent = texte;
  await act(async () => void document.head.insertBefore(balise, document.head.querySelector('title')));
  return balise;
};
const vider = () => document.head.querySelectorAll('title').forEach((t) => t.remove());
beforeEach(vider);
afterEach(vider);

describe('useTitreDeLOnglet', () => {
  it('le titre des métadonnées arrivé après le nom ne le reprend pas', async () => {
    renderHook(() => useTitreDeLOnglet('Awa Ndiaye · Console Takussan'));
    expect(document.title).toBe('Awa Ndiaye · Console Takussan');
    await titreDeNext('Utilisateur · Console Takussan');
    expect(document.title).toBe('Awa Ndiaye · Console Takussan');
  });

  it('sans nom encore lu, le titre de la page tient ; le nom passe devant sans le réécrire', async () => {
    const deLaPage = await titreDeNext('Utilisateur · Console Takussan');
    const { rerender } = renderHook(({ titre }: { titre: string | null }) => useTitreDeLOnglet(titre), {
      initialProps: { titre: null as string | null },
    });
    expect(document.title).toBe('Utilisateur · Console Takussan');
    rerender({ titre: 'Awa Ndiaye · Console Takussan' });
    expect(document.title).toBe('Awa Ndiaye · Console Takussan');
    expect(deLaPage.textContent).toBe('Utilisateur · Console Takussan');
  });

  it('l’écran parti, le nom part avec lui, et ne revient pas sur la page suivante', async () => {
    await titreDeNext('Utilisateur · Console Takussan');
    const { unmount } = renderHook(() => useTitreDeLOnglet('Awa Ndiaye · Console Takussan'));
    unmount();
    expect(document.title).toBe('Utilisateur · Console Takussan');
    await titreDeNext('Agences · Console Takussan');
    expect(document.title).toBe('Agences · Console Takussan');
  });
});
