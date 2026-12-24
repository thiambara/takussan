import { describe, expect, it } from 'vitest';

import { changeesAilleurs, suivreLaRelecture } from '../saisie-relue';

/** TCK-3579 (P303.09) — la règle seule ; ses preneurs passent `hooks/__tests__/saisie-relue.formulaires.test.tsx`. */
interface Fiche {
  readonly nom: string;
  readonly telephone: string;
  readonly points: readonly string[];
}
const LUE: Fiche = { nom: 'Dakar Immo', telephone: '33', points: ['a'] };
const modifies = (valeurs: Fiche, lue: Fiche) =>
  new Set((Object.keys(lue) as (keyof Fiche)[]).filter((c) => JSON.stringify(valeurs[c]) !== JSON.stringify(lue[c])));
const relire = (valeurs: Fiche, avant: Fiche, apres: Fiche, departs: Partial<Fiche> = {}) =>
  suivreLaRelecture({ valeurs, departs, avant, apres, modifiesAvant: modifies(valeurs, avant), modifiesApres: modifies(valeurs, apres) });

describe('suivreLaRelecture', () => {
  it('les champs non touchés suivent, les champs touchés gardent la saisie et leur départ', () => {
    const apres = { nom: 'Dakar Immobilier', telephone: '44', points: ['b'] };
    const { valeurs, departs } = relire({ ...LUE, telephone: '55' }, LUE, apres);
    expect(valeurs).toEqual({ nom: 'Dakar Immobilier', telephone: '55', points: ['b'] });
    expect(departs).toEqual({ telephone: '33' });
    expect(changeesAilleurs(departs, apres, modifies(valeurs, apres))).toEqual(new Set(['telephone']));
  });

  it('le départ reste celui de la première relecture : la valeur revenue à lui, plus rien à dire', () => {
    const milieu = { ...LUE, telephone: '44' };
    const saisie = { ...LUE, telephone: '55' };
    const premiere = relire(saisie, LUE, milieu);
    const seconde = relire(premiere.valeurs, milieu, LUE, premiere.departs);
    expect(seconde.departs).toEqual({ telephone: '33' });
    expect(changeesAilleurs(seconde.departs, LUE, modifies(seconde.valeurs, LUE)).size).toBe(0);
  });

  it('une liste changée à l’identique n’est pas un changement', () => {
    const { departs } = relire({ ...LUE, points: ['z'] }, LUE, { ...LUE, points: ['a'] });
    expect(changeesAilleurs(departs, { ...LUE, points: ['a'] }, new Set(['points'])).size).toBe(0);
  });
});
