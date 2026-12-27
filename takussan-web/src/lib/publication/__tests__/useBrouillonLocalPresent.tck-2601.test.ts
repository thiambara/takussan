// @vitest-environment jsdom
/**
 * TCK-2601 — ce que `/publish` sait du brouillon local avant de décider : rien encore (`null`), une
 * annonce à reprendre sans compte (`true`), rien (`false`), ou une annonce déjà versée au brouillon
 * serveur (`'verse'`, r1 : la page mène à sa reprise). TCK-3990 (P344.05) — pour le compte qui l'a versée, tant que ce
 * brouillon existe.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';

import { moteurEnMemoire, ouvrirBrouillonLocal } from '../brouillon-local';
import { useBrouillonLocalPresent } from '../useBrouillonLocalPresent';

const api = doublerLApi();
const CLE = 'property-create-wizard:publication';
const BROUILLON = /^\/api\/me\/wizard-drafts\//;
beforeEach(() => {
  api.sur('GET', BROUILLON, { data: { id: 1, key: CLE, step: 5, data: { type: 'studio' }, updated_at: null } });
});

type Preparation = (b: ReturnType<typeof ouvrirBrouillonLocal>) => Promise<void>;
const verser = (compte?: number): Preparation => async (b) => {
  await b.ecrireValeurs(5, { type: 'studio' });
  await b.ecrirePhotos([{ id: 'salon', fichier: new File(['x'], 'salon.jpg', { type: 'image/jpeg' }) }]);
  await b.marquerVerse(CLE, compte);
};

async function lire(preparer: Preparation, compte: number | null = 1) {
  const moteur = moteurEnMemoire();
  await preparer(ouvrirBrouillonLocal({ moteur }));
  const { result } = renderHook(() => useBrouillonLocalPresent(compte, () => ouvrirBrouillonLocal({ moteur })));
  expect(result.current).toBeNull();
  await waitFor(() => expect(result.current).not.toBeNull());
  return { present: result.current, reste: await ouvrirBrouillonLocal({ moteur }).ouvrir() };
}

describe('useBrouillonLocalPresent', () => {
  it('aucun brouillon : false', async () => {
    expect((await lire(async () => undefined)).present).toBe(false);
  });

  it('une annonce gardée : true', async () => {
    expect((await lire((b) => b.ecrireValeurs(2, { type: 'studio' }))).present).toBe(true);
  });

  it('r1 — versée par ce compte, au brouillon qui existe : « verse », même avec ses valeurs et ses photos', async () => {
    expect((await lire(verser(1))).present).toBe('verse');
  });

  it('publiée d’un autre appareil : false, la marque et ses photos effacées', async () => {
    api.refuser('GET', BROUILLON, 404, { message: 'absent' });
    const { present, reste } = await lire(verser(1));
    expect(present).toBe(false);
    expect(reste).toMatchObject({ verse: null, photos: [], valeurs: null });
  });

  it('le brouillon du serveur illisible : dans le doute, « verse », et rien ne s’efface', async () => {
    api.refuser('GET', BROUILLON, 500, { message: 'panne' });
    const { present, reste } = await lire(verser(1));
    expect(present).toBe('verse');
    expect(reste.photos).toHaveLength(1);
  });

  it.each([['un autre compte', 2], ['un visiteur', null]])('%s : false, sans rien effacer ni lire au serveur', async (_qui, compte) => {
    const { present, reste } = await lire(verser(1), compte);
    expect(present).toBe(false);
    expect(reste.photos).toHaveLength(1);
    expect(reste.verse?.compte).toBe(1);
    expect(api.appels()).toEqual([]);
  });

  it('une marque d’avant : suivie si le brouillon du serveur existe, laissée sinon', async () => {
    expect((await lire(verser())).present).toBe('verse');
    api.refuser('GET', BROUILLON, 404, { message: 'absent' });
    const { present, reste } = await lire(verser());
    expect(present).toBe(false);
    expect(reste.photos).toHaveLength(1);
  });

  it('attend la session, puis ne relit pas quand une autre s’ouvre sous elle', async () => {
    const moteur = moteurEnMemoire();
    await verser(1)(ouvrirBrouillonLocal({ moteur }));
    const { result, rerender } = renderHook(
      ({ compte }: { compte: number | null | undefined }) => useBrouillonLocalPresent(compte, () => ouvrirBrouillonLocal({ moteur })),
      { initialProps: { compte: undefined as number | null | undefined } },
    );
    await api.auRepos();
    expect(result.current).toBeNull();
    rerender({ compte: null });
    await waitFor(() => expect(result.current).toBe(false));
    rerender({ compte: 1 });
    await api.auRepos();
    expect(result.current).toBe(false);
  });
});
