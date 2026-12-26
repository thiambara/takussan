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
});
