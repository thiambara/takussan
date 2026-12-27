import { sansLaCle } from '@/lib/saisie-relue';

import type { ContactSurPlace } from './ContactsSurPlace';

/**
 * P330.03 (ADR-0153) — ce qu'on a touché aux contacts sur place d'une annonce que d'autres modifient aussi. La liste
 * affichée se déduit de la dernière lecture et de ce brouillon : un contact non touché suit la relecture, et l'envoi ne
 * porte que la différence.
 *
 * Le numéro d'un contact touché, lui, ne change pas sous les yeux : il reste celui d'où l'on est parti, et l'écran dit le
 * nouveau (`changesAilleurs`). Il n'est envoyé que s'il a été tapé : un numéro quitté par son titulaire ne revient pas.
 */
export type ContactEnregistre = ContactSurPlace & { readonly id: number };

interface Retouche {
  readonly depart: ContactEnregistre;
  /** Les seuls champs que la personne a changés. */
  readonly saisie: Partial<ContactSurPlace>;
}

export interface BrouillonDesContacts {
  readonly retouches: Readonly<Record<number, Retouche>>;
  readonly retires: readonly number[];
  readonly ajouts: readonly ContactSurPlace[];
}

export const BROUILLON_VIDE: BrouillonDesContacts = { retouches: {}, retires: [], ajouts: [] };

/** Un contact touché : `id` seul désigne, les champs présents changent ; sans `id`, un contact neuf. */
export type ContactTouche = Partial<ContactSurPlace>;

export interface DifferenceDesContacts {
  readonly touches: readonly ContactTouche[];
  readonly retires: readonly number[];
}

const CHAMPS = ['label', 'phone', 'has_whatsapp'] as const;

const parId = (contacts: readonly ContactEnregistre[], id: number) => contacts.find((c) => c.id === id);
const champsTapes = ({ depart, saisie }: Retouche) => CHAMPS.filter((champ) => champ in saisie && saisie[champ] !== depart[champ]);

const affiche = (retouche: Retouche, lu: ContactEnregistre): ContactEnregistre =>
  champsTapes(retouche).length === 0 ? lu : { ...lu, phone: retouche.depart.phone, ...retouche.saisie, id: lu.id };

/** Les contacts retirés ailleurs auxquels un numéro vient d'être tapé : ils restent, et s'ajouteront. */
const aRemettre = (lus: readonly ContactEnregistre[], { retouches }: BrouillonDesContacts): ContactEnregistre[] =>
  Object.values(retouches)
    .filter((r) => !parId(lus, r.depart.id) && champsTapes(r).includes('phone'))
    .map((r) => ({ ...r.depart, ...r.saisie, id: r.depart.id }));

/** Ce que l'éditeur montre : les contacts enregistrés, puis les ajouts. */
export function contactsAffiches(lus: readonly ContactEnregistre[], brouillon: BrouillonDesContacts): ContactSurPlace[] {
  return [
    ...lus
      .filter((c) => !brouillon.retires.includes(c.id))
      .map((c) => (brouillon.retouches[c.id] ? affiche(brouillon.retouches[c.id], c) : c)),
    ...aRemettre(lus, brouillon),
    ...brouillon.ajouts,
  ];
}

/** Le brouillon après un geste : `apres` est la liste que rend l'éditeur. */
export function apresLeGeste(lus: readonly ContactEnregistre[], brouillon: BrouillonDesContacts, apres: readonly ContactSurPlace[]): BrouillonDesContacts {
  const retouches = { ...brouillon.retouches };
  const retires = [...brouillon.retires];
  for (const avant of contactsAffiches(lus, brouillon)) {
    if (avant.id === undefined) continue;
    const ici = apres.find((c) => c.id === avant.id);
    const lu = parId(lus, avant.id);
    if (!ici) {
      delete retouches[avant.id];
      if (lu) retires.push(avant.id);
      continue;
    }
    const changes = CHAMPS.filter((champ) => ici[champ] !== avant[champ]);
    if (changes.length === 0) continue;
    const enCours = retouches[avant.id];
    // Revenu à son départ, un contact n'est plus touché : la retouche suivante part de la valeur du jour.
    const base = enCours && (!lu || champsTapes(enCours).length > 0) ? enCours : lu && { depart: lu, saisie: {} };
    if (base) retouches[avant.id] = { ...base, saisie: { ...base.saisie, ...Object.fromEntries(changes.map((champ) => [champ, ici[champ]])) } };
  }
  return { retouches, retires, ajouts: apres.filter((c) => c.id === undefined) };
}

/** Ce qui n'est pas enregistré, ou `null`. */
export function difference(lus: readonly ContactEnregistre[], brouillon: BrouillonDesContacts): DifferenceDesContacts | null {
  const modifies = lus.flatMap((lu): ContactTouche[] => {
    const retouche = brouillon.retouches[lu.id];
    if (!retouche) return [];
    const champs = champsTapes(retouche).filter((champ) => retouche.saisie[champ] !== lu[champ]);
    return champs.length === 0 ? [] : [{ id: lu.id, ...Object.fromEntries(champs.map((champ) => [champ, retouche.saisie[champ]])) }];
  });
  const touches = [...modifies, ...aRemettre(lus, brouillon), ...brouillon.ajouts];
  const retires = brouillon.retires.filter((id) => parId(lus, id));
  return touches.length === 0 && retires.length === 0 ? null : { touches, retires };
}

/** Les champs d'un contact touché dont la valeur enregistrée n'est plus celle d'où l'on est parti ; `''`, il a été retiré. */
export function changesAilleurs(
  lus: readonly ContactEnregistre[],
  brouillon: BrouillonDesContacts,
  contact: ContactSurPlace,
): Partial<Pick<ContactSurPlace, 'label' | 'phone'>> {
  const retouche = contact.id === undefined ? undefined : brouillon.retouches[contact.id];
  if (!retouche || champsTapes(retouche).length === 0) return {};
  const lu = parId(lus, retouche.depart.id);
  if (!lu) return { phone: '' };
  const change = (champ: 'label' | 'phone') => lu[champ] !== retouche.depart[champ] && lu[champ] !== contact[champ];
  return { ...(change('label') ? { label: lu.label } : {}), ...(change('phone') ? { phone: lu.phone } : {}) };
}

/** Reprendre la valeur enregistrée d'un champ ; celle d'un contact retiré ailleurs, c'est son retrait. */
export function reprendre(lus: readonly ContactEnregistre[], brouillon: BrouillonDesContacts, id: number, champ: 'label' | 'phone'): BrouillonDesContacts {
  const retouches = { ...brouillon.retouches };
  const retouche = retouches[id];
  const lu = parId(lus, id);
  if (retouche && lu) {
    retouches[id] = { depart: { ...retouche.depart, [champ]: lu[champ] }, saisie: sansLaCle(retouche.saisie, champ) };
  } else {
    delete retouches[id];
  }
  return { ...brouillon, retouches };
}
