// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

import { useWizardDraft } from '../useWizardDraft';

/**
 * TCK-3381 (P285.01) — un brouillon qui ne se lit pas n'est pas un brouillon vide : tant que la lecture n'a rendu ni
 * brouillon ni 404, rien ne s'écrit (le `PUT` remplace le brouillon entier).
 */
const BROUILLON = { id: 1, key: 'k', step: 3, data: { nom: 'gardé' }, updated_at: '2026-12-24T04:00:00Z' };
let lecture: number;
let methodes: string[];

beforeEach(() => {
  lecture = 500;
  methodes = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit = {}) => {
      const methode = init.method ?? 'GET';
      methodes.push(methode);
      if (methode === 'GET' && lecture !== 200) return new Response('{}', { status: lecture });
      return new Response(JSON.stringify({ data: BROUILLON }), { status: 200 });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const attendre = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const monter = async () => {
  const rendu = renderHook(() => useWizardDraft<{ nom: string }>('k', { debounceMs: 10 }));
  await waitFor(() => expect(rendu.result.current.isLoading).toBe(false));
  return rendu;
};

describe('useWizardDraft — la lecture échoue', () => {
  it('500 : l’échec se dit à part, aucune saisie ne part, et `flush()` ne dit pas « rien à écrire »', async () => {
    const { result } = await monter();
    expect(result.current.lectureEnEchec).toMatchObject({ status: 500 });

    act(() => result.current.save(0, { nom: 'x' }));
    await attendre(40);
    let sort: unknown;
    await act(async () => {
      sort = await result.current.flush();
    });

    expect(sort).toMatchObject({ ok: false, ecrit: false });
    expect(methodes).toEqual(['GET']);
  });

  it('« Réessayer » relit le brouillon, et l’enregistrement reprend', async () => {
    const { result } = await monter();
    lecture = 200;
    act(() => result.current.relire());
    await waitFor(() => expect(result.current.draft).toEqual(BROUILLON));
    expect(result.current.lectureEnEchec).toBeNull();

    act(() => result.current.save(3, { nom: 'y' }));
    await waitFor(() => expect(methodes).toEqual(['GET', 'GET', 'PUT']));
  });

  it('404 : aucun brouillon, la lecture compte comme faite', async () => {
    lecture = 404;
    const { result } = await monter();
    expect(result.current.lectureEnEchec).toBeNull();
    act(() => result.current.save(0, { nom: 'x' }));
    await waitFor(() => expect(methodes).toEqual(['GET', 'PUT']));
  });

  it('un enregistrement refusé reste une erreur d’écriture', async () => {
    lecture = 404;
    const { result } = await monter();
    vi.mocked(fetch).mockResolvedValueOnce(new Response('{}', { status: 500 }));
    act(() => result.current.save(0, { nom: 'x' }));
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.lectureEnEchec).toBeNull();
  });
});
