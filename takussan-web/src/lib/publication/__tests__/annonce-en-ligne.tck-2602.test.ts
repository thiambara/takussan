import { describe, expect, it } from 'vitest';

import { etatDeLAnnonce } from '../annonce-en-ligne';

/**
 * TCK-2602 — l'écran « en ligne » ne sert que l'annonce d'un espace PARTICULIER : publique et visible
 * (`en-ligne`), ou en modération (`verification`). Tout autre bien retourne à sa fiche (`null`).
 */
const PARTICULIER = { id: 7, name: 'Awa Diop', slug: 'awa', logo_url: null, verified: false, rating: null, kind: 'individual' as const };
const BIEN = { status: 'available', is_online: true, slug: 'studio-mermoz', agency: PARTICULIER };

describe('TCK-2602 — etatDeLAnnonce', () => {
  it('un bien publié d’un espace particulier : en ligne', () => {
    expect(etatDeLAnnonce(BIEN)).toBe('en-ligne');
    expect(etatDeLAnnonce({ ...BIEN, status: 'pending' })).toBe('en-ligne');
  });

  it('en modération : en vérification', () => {
    expect(etatDeLAnnonce({ ...BIEN, status: 'pending_review', is_online: false })).toBe('verification');
  });

  it.each([
    ['agence standard', { ...BIEN, agency: { ...PARTICULIER, kind: 'standard' as const } }],
    ['agence illisible', { ...BIEN, agency: null }],
    ['sorte d’agence absente', { ...BIEN, agency: { ...PARTICULIER, kind: undefined } }],
    ['brouillon', { ...BIEN, status: 'draft', is_online: false }],
    ['privé', { ...BIEN, is_online: false }],
    ['loué', { ...BIEN, status: 'rented', is_online: false }],
    ['disponible et public, mais hors ligne (TCK-4091)', { ...BIEN, is_online: false }],
    ['sans slug', { ...BIEN, slug: '' }],
  ])('%s : la fiche (null)', (_cas, bien) => {
    expect(etatDeLAnnonce(bien)).toBeNull();
  });
});
