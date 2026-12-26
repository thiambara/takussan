import type { BailleurDuChoix, BailleurInvite } from './ChoixDuBailleur';

/**
 * TCK-3988 (P344.01) — le bailleur choisi à l'étape 1, tel que le brouillon le garde : son identifiant et l'agence où il a
 * été choisi, jamais son nom. Rangé à part des valeurs du formulaire (`CLE_DU_TITULAIRE`), que la reprise rend telles quelles.
 */
export interface TitulaireDuBrouillon {
  readonly agence: number;
  /** Le compte du bailleur désigné. */
  readonly owner_id?: number;
  /** Ou le profil du bailleur invité ; jamais les deux. */
  readonly pending_owner_profile_id?: number;
}

export const CLE_DU_TITULAIRE = 'titulaire';

export interface ChoixDuTitulaire {
  readonly ownerId: number | null;
  readonly invite: BailleurInvite | null;
}

/** `illisible` : la liste n'a pas pu être lue, le choix est gardé et l'API juge. */
export type IssueDuTitulaire =
  | { readonly sort: 'garde'; readonly choix: ChoixDuTitulaire }
  | { readonly sort: 'illisible' }
  | { readonly sort: 'perdu' };

const estIdentifiant = (valeur: unknown): valeur is number => typeof valeur === 'number' && Number.isInteger(valeur) && valeur > 0;

export function titulaireDuChoix(agence: number | null, { ownerId, invite }: ChoixDuTitulaire): TitulaireDuBrouillon | null {
  if (agence === null) return null;
  if (ownerId !== null) return { agence, owner_id: ownerId };
  return invite === null ? null : { agence, pending_owner_profile_id: invite.profileId };
}

/** `null` : un brouillon sans bailleur, ou d'avant cette clé. */
export function lireLeTitulaire(donnees: object | null | undefined): TitulaireDuBrouillon | null {
  const brut = (donnees as Record<string, unknown> | null | undefined)?.[CLE_DU_TITULAIRE] as Record<string, unknown> | null | undefined;
  if (!brut || !estIdentifiant(brut.agence)) return null;
  if (estIdentifiant(brut.owner_id)) return { agence: brut.agence, owner_id: brut.owner_id };
  return estIdentifiant(brut.pending_owner_profile_id)
    ? { agence: brut.agence, pending_owner_profile_id: brut.pending_owner_profile_id }
    : null;
}

/** Les valeurs du formulaire, et le titulaire à côté. */
export function avecLeTitulaire<T extends object>(valeurs: T, titulaire: TitulaireDuBrouillon | null): T {
  return titulaire === null ? valeurs : { ...valeurs, [CLE_DU_TITULAIRE]: titulaire };
}

/** Ce que le formulaire reçoit du brouillon. */
export function sansLeTitulaire(donnees: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(donnees).filter(([cle]) => cle !== CLE_DU_TITULAIRE));
}

/** Le choix reposé sans avoir pu être rejugé : aucun nom à dire. */
export function choixSansNom(titulaire: TitulaireDuBrouillon): ChoixDuTitulaire {
  const profil = titulaire.pending_owner_profile_id;
  return { ownerId: titulaire.owner_id ?? null, invite: profil === undefined ? null : { profileId: profil, nom: null } };
}

/**
 * Le titulaire gardé, rejugé sur les bailleurs que l'agence propose aujourd'hui. Un invité qui a accepté depuis figure parmi
 * les actifs, sous le même profil : le bien va à son compte.
 */
export function jugerLeTitulaire(
  titulaire: TitulaireDuBrouillon,
  actifs: readonly BailleurDuChoix[],
  invites: readonly BailleurDuChoix[],
  nomDe: (bailleur: BailleurDuChoix) => string,
): IssueDuTitulaire {
  if (titulaire.owner_id !== undefined) {
    return actifs.some((b) => b.user_id === titulaire.owner_id)
      ? { sort: 'garde', choix: { ownerId: titulaire.owner_id, invite: null } }
      : { sort: 'perdu' };
  }
  const profil = titulaire.pending_owner_profile_id;
  const invite = invites.find((b) => b.id === profil && b.user_id === null && b.pending_invitation_id != null);
  if (invite) return { sort: 'garde', choix: { ownerId: null, invite: { profileId: invite.id, nom: nomDe(invite) } } };
  const inscrit = actifs.find((b) => b.id === profil);
  return inscrit?.user_id != null ? { sort: 'garde', choix: { ownerId: inscrit.user_id, invite: null } } : { sort: 'perdu' };
}
