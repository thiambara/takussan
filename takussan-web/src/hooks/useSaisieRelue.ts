'use client';

import { useState } from 'react';

import { changeesAilleurs, memeValeurLue, sansLaCle, suivreLaRelecture } from '@/lib/saisie-relue';

interface EtatDeLaSaisie<V> {
  readonly lue: V;
  /** Les seuls champs touchés : les autres se lisent sur `lue`. */
  readonly saisies: Partial<V>;
  readonly departs: Partial<V>;
}

export interface SaisieRelue<V> {
  /** Ce que l'écran affiche : la dernière lecture, sauf les champs touchés. */
  readonly valeurs: V;
  readonly modifies: ReadonlySet<string>;
  /** Les champs touchés dont la valeur enregistrée a changé entre-temps. */
  readonly changees: ReadonlySet<string>;
  readonly saisir: <C extends keyof V>(cle: C, valeur: V[C]) => void;
  /** Reprendre la valeur enregistrée d'un champ. */
  readonly reprendre: (cle: keyof V) => void;
  /** Oublier toute la saisie : « Annuler », un enregistrement réussi, un autre objet affiché. */
  readonly annuler: () => void;
}

/**
 * TCK-3579 (P303.09) — l'état d'un formulaire dont la lecture (`lue`) peut se relire pendant la saisie. La règle est
 * dans `lib/saisie-relue`.
 *
 * `lue` peut être un objet neuf à chaque rendu : c'est son contenu qui se compare. La saisie suit la relecture PENDANT le
 * rendu (comme `useStateSyncedWith`), l'écran n'affiche donc jamais l'ancienne valeur.
 *
 * Un champ revenu à sa valeur ne quitte `saisies` qu'à la relecture, pas à la frappe : retirer « 5.0 » dès qu'il vaut 5
 * empêcherait de taper « 5.05 ».
 *
 * @param meme deux valeurs d'un champ sont-elles la même (« 480 » et 480, deux listes dans un autre ordre) ?
 */
export function useSaisieRelue<V extends object>(
  lue: V,
  meme: (cle: keyof V & string, a: V[keyof V], b: V[keyof V]) => boolean = (_, a, b) => memeValeurLue(a, b),
): SaisieRelue<V> {
  const [etat, setEtat] = useState<EtatDeLaSaisie<V>>({ lue, saisies: {}, departs: {} });

  const cles = Object.keys(lue) as (keyof V & string)[];
  const valeurs: V = { ...lue };
  for (const cle of cles) {
    if (cle in etat.saisies) valeurs[cle] = etat.saisies[cle] as V[typeof cle];
  }
  const modifiesContre = (reference: V) => new Set<string>(cles.filter((cle) => cle in etat.saisies && !meme(cle, valeurs[cle], reference[cle])));
  const modifies = modifiesContre(lue);

  if (!memeValeurLue(etat.lue, lue)) {
    const suivie = suivreLaRelecture({
      valeurs,
      departs: etat.departs,
      avant: etat.lue,
      apres: lue,
      modifiesAvant: modifiesContre(etat.lue),
      modifiesApres: modifies,
    });
    const saisies: Partial<V> = {};
    for (const cle of Object.keys(suivie.departs) as (keyof V & string)[]) saisies[cle] = suivie.valeurs[cle];
    setEtat({ lue, saisies, departs: suivie.departs });
  }

  return {
    valeurs,
    modifies,
    changees: changeesAilleurs(etat.departs, lue, modifies),
    saisir: (cle, valeur) => setEtat((e) => ({ ...e, saisies: { ...e.saisies, [cle]: valeur } })),
    reprendre: (cle) => setEtat((e) => ({ ...e, saisies: sansLaCle(e.saisies, cle), departs: sansLaCle(e.departs, cle) })),
    annuler: () => setEtat((e) => ({ ...e, saisies: {}, departs: {} })),
  };
}
