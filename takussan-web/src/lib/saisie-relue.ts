/**
 * TCK-3579 (P303.09) — ce qu'un formulaire fait d'une version RELUE pendant qu'il est ouvert, une fois pour tous.
 *
 * - un champ non touché suit la version relue, sans rien dire : le garder le ferait passer pour une modification de la
 *   personne, et l'envoi suivant remettrait l'ancienne valeur ;
 * - un champ touché garde la saisie. Son DÉPART est la valeur qu'il avait avant la première relecture : quand la valeur
 *   enregistrée n'est plus celle-là, l'écran le dit (`changeesAilleurs`, puis `<ValeurChangeeAilleurs>`).
 *
 * Deux preneurs : `useSaisieRelue` quand l'état vit dans le composant, `suivreLaRelecture` quand il vit dans
 * react-hook-form (la fiche de l'agence). Tout formulaire qui la prend passe
 * `hooks/__tests__/saisie-relue.formulaires.test.tsx`.
 */

/** Deux valeurs lues de l'API sont-elles la même ? */
export function memeValeurLue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export interface SaisieSuivie<V> {
  readonly valeurs: V;
  /** Le départ de chaque champ qui garde la saisie ; aucun pour les autres. */
  readonly departs: Partial<V>;
}

/**
 * La saisie après une relecture. Un champ n'est gardé que s'il diffère des DEUX lectures : revenu à l'ancienne, ce n'est
 * plus une saisie ; égal à la nouvelle (la personne vient de l'enregistrer), il n'a plus rien à garder.
 */
export function suivreLaRelecture<V extends object>({
  valeurs,
  departs,
  avant,
  apres,
  modifiesAvant,
  modifiesApres,
}: SaisieSuivie<V> & {
  readonly avant: V;
  readonly apres: V;
  /** Les champs que la saisie modifie, jugés contre chaque lecture. */
  readonly modifiesAvant: ReadonlySet<string>;
  readonly modifiesApres: ReadonlySet<string>;
}): SaisieSuivie<V> {
  const suivies = { ...apres };
  const gardes: Partial<V> = {};
  for (const cle of Object.keys(apres) as (keyof V & string)[]) {
    if (!modifiesAvant.has(cle) || !modifiesApres.has(cle)) continue;
    suivies[cle] = valeurs[cle];
    gardes[cle] = cle in departs ? departs[cle] : avant[cle];
  }
  return { valeurs: suivies, departs: gardes };
}

/** Les champs touchés dont la valeur enregistrée n'est plus celle d'où la saisie est partie. */
export function changeesAilleurs<V extends object>(departs: Partial<V>, lue: V, modifies: ReadonlySet<string>): Set<string> {
  return new Set((Object.keys(departs) as (keyof V & string)[]).filter((cle) => modifies.has(cle) && !memeValeurLue(departs[cle], lue[cle])));
}

/** `objet` sans l'une de ses clés. */
export function sansLaCle<V extends object>(objet: Partial<V>, cle: keyof V): Partial<V> {
  const reste = { ...objet };
  delete reste[cle];
  return reste;
}

/**
 * P378 (TCK-4078) — les champs changés PENDANT l'envoi : ce qui est à l'écran n'est plus ce qui est parti. Au succès,
 * eux seuls gardent la saisie ; les autres suivent la réponse.
 */
export function retapesPendantLEnvoi<V extends object>(courantes: V, envoyees: V): Partial<V> {
  const retapes: Partial<V> = {};
  for (const cle of Object.keys(courantes) as (keyof V)[]) {
    if (!memeValeurLue(courantes[cle], envoyees[cle])) retapes[cle] = courantes[cle];
  }
  return retapes;
}
