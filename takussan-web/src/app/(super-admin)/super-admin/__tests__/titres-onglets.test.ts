import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import en from '@/messages/en.json';
import fr from '@/messages/fr.json';
import wo from '@/messages/wo.json';
import { resous, titresDesPages } from '@/test/titres-d-onglet';

/**
 * TCK-3905 (P337.01) — chaque page de la console qui rend un écran exporte son titre d'onglet. Posé dans le navigateur, le
 * titre de « Utilisateurs » était repris par celui du site public, huit chargements directs sur huit.
 */
const TITRES = titresDesPages(join(dirname(fileURLToPath(import.meta.url)), '..'));
const DICTIONNAIRES: Readonly<Record<string, unknown>> = { fr, en, wo };

describe('les titres d’onglet de la console', () => {
  it('le recensement lit bien des pages', () => {
    expect(TITRES.length).toBeGreaterThanOrEqual(40);
  });

  it('chaque page exporte un titre tiré du dictionnaire', () => {
    expect(TITRES.filter((t) => t.cles.length === 0).map((t) => t.rel)).toEqual([]);
  });

  it.each(['fr', 'en', 'wo'])('chaque titre existe en %s', (langue) => {
    const absentes = TITRES.flatMap((t) => t.cles).filter((cle) => typeof resous(DICTIONNAIRES[langue], cle) !== 'string');
    expect(absentes).toEqual([]);
  });

  // P337.06 — neuf titres du Radar et celui des demandes de droits s'arrêtaient avant le nom de la console. Le wolof écrit
  // avant la pause garde ses mots (« Konsol Takussan »), donc son tiret.
  it.each([
    ['fr', / · Console Takussan$/],
    ['en', / · Takussan console$/i],
    ['wo', /( · Console| — Konsol) Takussan$/],
  ] as const)('chaque titre finit par le nom de la console en %s', (langue, fin) => {
    // `onglets.…` : le nom d'un onglet, glissé dans le titre d'une page (« {onglet} · Mise en avant · … »).
    const titres = TITRES.flatMap((t) => t.cles.filter((cle) => !cle.includes('.onglets.'))).map((cle) => resous(DICTIONNAIRES[langue], cle));
    expect(titres.filter((titre) => !fin.test(String(titre)))).toEqual([]);
  });

  it('les alertes et leurs règles n’ont pas le même titre', () => {
    const cleDe = (rel: string) => TITRES.find((t) => t.rel === rel)?.cles[0];
    expect(cleDe('alerts/rules/page.tsx')).toBeDefined();
    expect(resous(fr, cleDe('alerts/rules/page.tsx')!)).not.toBe(resous(fr, cleDe('alerts/page.tsx')!));
  });
});
