/**
 * TCK-3864 (P330.01, ADR-0153 § 1) — le brouillon d'un état des lieux que deux personnes remplissent : ce que l'écran
 * garde, ce qu'il suit, et ce qu'il envoie.
 *
 *  · une pièce NON TOUCHÉE suit la relecture (contenu, ajout, retrait) ;
 *  · une pièce TOUCHÉE garde la saisie, et retient d'où elle est partie (`departs`) : changée aussi ailleurs, l'écran
 *    le dit (`changeeAilleurs`), sans bloquer ;
 *  · l'envoi est la DIFFÉRENCE avec la dernière lecture : pièces touchées ou ajoutées, et pièces retirées.
 *
 * Une relecture peut rendre notre propre envoi AVANT que sa réponse arrive (`envoi`) : ce n'est pas le travail d'un autre.
 */
import type { InventoryPiecesPatch } from '@/lib/queries/inventory';
import type { InventoryRoom, InventoryType } from '@/types/inventory';

import { montant, piecesPourLeServeur } from './parcours';

export interface Suivi {
  readonly type: InventoryType;
  /** La valeur reçue du parent, comparée par référence : une relecture en donne une neuve. */
  readonly recues: readonly InventoryRoom[];
  /** Les pièces telles que le serveur les a, à notre connaissance. */
  readonly lues: readonly InventoryRoom[];
  readonly pieces: readonly InventoryRoom[];
  /** La clé de la pièce à l'écran. */
  readonly courante: string;
  readonly departs: Readonly<Record<string, InventoryRoom>>;
  /** Les pièces parties, dont la réponse n'est pas arrivée. */
  readonly envoi: readonly InventoryRoom[];
}

/** L'identité d'une pièce : son identifiant, que l'API pose toujours ; à défaut son nom. */
export const cleDe = (room: Pick<InventoryRoom, 'id' | 'name'>): string => room.id ?? room.name;

const parCle = (rooms: readonly InventoryRoom[], cle: string) => rooms.find((r) => cleDe(r) === cle);
const texte = (v: string | null | undefined) => v?.trim() || null;

/** Le contenu d'une pièce, tel que l'API le garderait (textes sans blancs autour, vide = nul). */
function contenu(room: InventoryRoom, type: InventoryType) {
  const [r] = piecesPourLeServeur([room], type);
  return {
    name: texte(r.name),
    condition: r.condition,
    notes: texte(r.notes),
    elements: (r.elements ?? []).map((e) => [e.id ?? null, texte(e.label), e.state ?? null, texte(e.notes), montant(e.retention_amount), texte(e.retention_reason)]),
  };
}

const meme = (a: InventoryRoom | undefined, b: InventoryRoom | undefined, type: InventoryType) =>
  a === b || (a !== undefined && b !== undefined && JSON.stringify(contenu(a, type)) === JSON.stringify(contenu(b, type)));

/** « Terminée » compte pour l'envoi, jamais pour dire qu'un autre a changé la pièce. */
const touchee = (room: InventoryRoom, lues: readonly InventoryRoom[], type: InventoryType) => {
  const lue = parCle(lues, cleDe(room));
  return !meme(room, lue, type) || (room.completed === true) !== (lue?.completed === true);
};

export function demarrerLeSuivi(rooms: readonly InventoryRoom[], type: InventoryType, index: number): Suivi {
  return { type, recues: rooms, lues: rooms, pieces: rooms, courante: rooms[index] ? cleDe(rooms[index]) : '', departs: {}, envoi: [] };
}

export const indexCourant = (suivi: Suivi): number => Math.max(suivi.pieces.findIndex((r) => cleDe(r) === suivi.courante), 0);

/** Les pièces remplacées ; la pièce à l'écran reste la même, ou celle qui prend son rang quand elle est partie. */
export function avecPieces(suivi: Suivi, pieces: readonly InventoryRoom[]): Suivi {
  const courante = parCle(pieces, suivi.courante) ? suivi.courante : cleDe(pieces[Math.min(indexCourant(suivi), pieces.length - 1)] ?? { name: '' });
  return { ...suivi, pieces, courante };
}

/** L'état après une relecture. */
export function suivreLaRelecture(suivi: Suivi, recues: readonly InventoryRoom[]): Suivi {
  const { type } = suivi;
  const departs: Record<string, InventoryRoom> = {};
  /** Le contenu de cette pièce garde-t-il la saisie devant cette lecture ? */
  const gardee = (room: InventoryRoom): boolean => {
    const cle = cleDe(room);
    if (meme(room, parCle(suivi.lues, cle), type) || meme(room, parCle(recues, cle), type)) return false;
    const depart = suivi.departs[cle] ?? parCle(suivi.lues, cle);
    const lue = parCle(recues, cle);
    const notreEnvoi = lue !== undefined && meme(lue, parCle(suivi.envoi, cle), type);
    if (depart && !notreEnvoi) departs[cle] = depart;
    return true;
  };

  const pieces: InventoryRoom[] = [];
  for (const lue of recues) {
    const ici = parCle(suivi.pieces, cleDe(lue));
    // Connue et absente de l'écran : la personne l'a retirée, et le retrait n'est pas encore parti.
    if (!ici && parCle(suivi.lues, cleDe(lue))) continue;
    const suivie = ici && gardee(ici) ? ici : lue;
    // « Terminée » ne se défait jamais : cochée d'un côté, elle le reste.
    pieces.push(ici?.completed || lue.completed ? { ...suivie, completed: true } : suivie);
  }
  for (const ici of suivi.pieces) {
    if (!parCle(recues, cleDe(ici)) && gardee(ici)) pieces.push(ici);
  }

  // Chacun a retiré le reste de l'autre : il en faut une, la lecture fait foi.
  const suivies = pieces.length > 0 ? pieces : recues;
  return avecPieces({ ...suivi, recues, lues: recues, departs }, suivies);
}

/** Ce qui n'est pas enregistré, ou `null`. */
export function difference({ type, lues, pieces }: Suivi): InventoryPiecesPatch | null {
  const touchees = pieces.filter((r) => touchee(r, lues, type));
  const retirees = lues.filter((r) => !parCle(pieces, cleDe(r))).flatMap((r) => (r.id ? [r.id] : []));
  if (touchees.length === 0 && retirees.length === 0) return null;
  return {
    ...(touchees.length > 0 ? { touched_rooms: piecesPourLeServeur(touchees, type) } : {}),
    ...(retirees.length > 0 ? { removed_room_ids: retirees } : {}),
  };
}

/** L'envoi est parti : une relecture qui le rend n'annonce pas le travail d'un autre. */
export const envoiParti = (suivi: Suivi, corps: InventoryPiecesPatch): Suivi => ({ ...suivi, envoi: corps.touched_rooms ?? [] });

/** L'API a répondu : ce qui est parti est enregistré ; ce qui a été saisi depuis reste à envoyer. */
export function envoiFini(suivi: Suivi, corps: InventoryPiecesPatch): Suivi {
  const envoyees = corps.touched_rooms ?? [];
  const lues = suivi.lues.filter((r) => !(r.id && corps.removed_room_ids?.includes(r.id))).map((r) => parCle(envoyees, cleDe(r)) ?? r);
  const departs = { ...suivi.departs };
  for (const r of envoyees) delete departs[cleDe(r)];
  return { ...suivi, lues: [...lues, ...envoyees.filter((r) => !parCle(lues, cleDe(r)))], departs, envoi: [] };
}

/**
 * La même pièce changée des deux côtés : d'où la saisie est partie, et ce qui est enregistré maintenant
 * (`undefined` : un autre l'a retirée).
 */
export function changeeAilleurs(suivi: Suivi, room: InventoryRoom): { readonly depart: InventoryRoom; readonly enregistree: InventoryRoom | undefined } | null {
  const depart = suivi.departs[cleDe(room)];
  const enregistree = parCle(suivi.lues, cleDe(room));
  return depart && !meme(room, enregistree, suivi.type) && !meme(depart, enregistree, suivi.type) ? { depart, enregistree } : null;
}

/** Reprendre la pièce enregistrée, ou son retrait. */
export function reprendre(suivi: Suivi, room: InventoryRoom): Suivi {
  const cle = cleDe(room);
  const enregistree = parCle(suivi.lues, cle);
  const departs = { ...suivi.departs };
  delete departs[cle];
  return avecPieces({ ...suivi, departs }, suivi.pieces.flatMap((r) => (cleDe(r) !== cle ? [r] : enregistree ? [enregistree] : [])));
}
