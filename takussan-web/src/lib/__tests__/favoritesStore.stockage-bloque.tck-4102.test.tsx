// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { add, useFacettesDe, useFavorites, usePrixALAjout } from '../favoritesStore';

/** TCK-4102 — navigateur qui bloque les données du site : l'accès à `localStorage` lève, la page doit tenir. */
describe('favoritesStore sans stockage local', () => {
  afterEach(() => vi.restoreAllMocks());

  it('rend des favoris vides au lieu de faire tomber la page', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    });

    const { result } = renderHook(() => ({ favoris: useFavorites(), prix: usePrixALAjout(), facettes: useFacettesDe(1) }));

    expect(result.current.favoris.ids).toEqual([]);
    expect(result.current.prix).toEqual({});
    expect(result.current.facettes).toBeNull();
    expect(() => act(() => add(1))).not.toThrow();
  });
});
