import { describe, expect, it } from 'vitest';

import type { InventoryRoom } from '@/types/inventory';

import { avecPieces, changeeAilleurs, demarrerLeSuivi, difference, envoiFini, envoiParti, indexCourant, reprendre, suivreLaRelecture } from '../suivi';

/** TCK-3864 (P330.01) — ce que le parcours garde, suit et envoie quand le brouillon se relit. */
const p = (nom: string, plus: Partial<InventoryRoom> = {}): InventoryRoom => ({ id: `id-${nom}`, name: nom, condition: 'good', notes: null, completed: false, elements: [{ id: `e-${nom}`, label: 'Murs', state: null, notes: null }], ...plus });
const [A, B, C] = [p('A'), p('B'), p('C')];
const remplacer = (s: ReturnType<typeof demarrerLeSuivi>, r: InventoryRoom) => avecPieces(s, s.pieces.map((x) => (x.id === r.id ? r : x)));
const noms = (rooms: readonly InventoryRoom[]) => rooms.map((r) => r.name);

describe('le suivi du brouillon', () => {
  it('rien de touché : rien à envoyer, et tout suit la relecture', () => {
    const s = demarrerLeSuivi([A, B], 'move_in', 1);
    expect(difference(s)).toBeNull();
    const relu = suivreLaRelecture(s, [C, { ...A, notes: 'x' }, B]);
    expect(noms(relu.pieces)).toEqual(['C', 'A', 'B']);
    expect(difference(relu)).toBeNull();
    expect(indexCourant(relu), 'la pièce à l’écran reste la même, à un autre rang').toBe(2);
  });

  it('« terminée » suit son chemin sans emporter le contenu : ni la saisie d’un autre, ni sa coche', () => {
    const s = remplacer(demarrerLeSuivi([A, B], 'move_in', 0), { ...A, completed: true });
    const relu = suivreLaRelecture(s, [{ ...A, notes: 'De B' }, B]);
    expect(relu.pieces[0]).toMatchObject({ notes: 'De B', completed: true });
    expect(changeeAilleurs(relu, relu.pieces[0])).toBeNull();

    const saisie = suivreLaRelecture(remplacer(demarrerLeSuivi([A, B], 'move_in', 0), { ...A, notes: 'De A' }), [{ ...A, completed: true }, B]);
    expect(difference(saisie)?.touched_rooms?.[0]).toMatchObject({ notes: 'De A', completed: true });
    expect(changeeAilleurs(saisie, saisie.pieces[0]), 'la coche d’un autre n’est pas un changement à dire').toBeNull();
  });

  it('une pièce touchée ici et retirée ailleurs reste, et le dit ; la reprendre la retire', () => {
    const s = suivreLaRelecture(remplacer(demarrerLeSuivi([A, B], 'move_in', 0), { ...A, notes: 'De A' }), [B]);
    expect(noms(s.pieces)).toEqual(['B', 'A']);
    expect(changeeAilleurs(s, s.pieces[1])).toEqual({ depart: A, enregistree: undefined });
    expect(noms(reprendre(s, s.pieces[1]).pieces)).toEqual(['B']);
  });

  it('une pièce ajoutée ici survit à la relecture ; un retrait ici aussi, jusqu’à son envoi', () => {
    const s = suivreLaRelecture(avecPieces(demarrerLeSuivi([A, B], 'move_in', 0), [B, C]), [A, B]);
    expect(noms(s.pieces)).toEqual(['B', 'C']);
    const corps = difference(s)!;
    expect(corps).toMatchObject({ touched_rooms: [{ id: 'id-C' }], removed_room_ids: ['id-A'] });
    const fini = envoiFini(envoiParti(s, corps), corps);
    expect(difference(fini)).toBeNull();
    expect(difference(suivreLaRelecture(fini, [B, C]))).toBeNull();
  });

  it('chacun a retiré ce que l’autre gardait : la lecture fait foi, l’écran n’est jamais vide', () => {
    const s = suivreLaRelecture(avecPieces(demarrerLeSuivi([A, B], 'move_in', 0), [B]), [A]);
    expect(noms(s.pieces)).toEqual(['A']);
  });

  it('une retenue relue « 35000.00 » est celle qu’on a envoyée', () => {
    const avec = (retention_amount: number | string) => p('A', { elements: [{ id: 'e-A', label: 'Murs', state: 'endommagé', notes: null, retention_amount }] });
    const s = remplacer(demarrerLeSuivi([A], 'move_out', 0), avec(35000));
    const relu = suivreLaRelecture(envoiFini(s, difference(s)!), [avec('35000.00')]);
    expect(difference(relu)).toBeNull();
    expect(relu.departs).toEqual({});
  });
});
