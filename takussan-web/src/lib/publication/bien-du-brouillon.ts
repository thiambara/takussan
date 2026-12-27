/**
 * TCK-4054 (P350.01) — le bien déjà créé par « Publier », tel que le brouillon le garde : son numéro seul, à part des
 * valeurs du formulaire (comme `CLE_DU_TITULAIRE`). Une reprise ne crée donc plus un second bien.
 */
export const CLE_DU_BIEN_CREE = 'bien_cree';

/** `null` : rien n'a encore été créé depuis ce brouillon. */
export function lireLeBienCree(donnees: object | null | undefined): number | null {
  const id = (donnees as Record<string, unknown> | null | undefined)?.[CLE_DU_BIEN_CREE];
  return typeof id === 'number' && Number.isInteger(id) && id > 0 ? id : null;
}

export function avecLeBienCree<T extends object>(donnees: T, id: number | null): T {
  return id === null ? donnees : { ...donnees, [CLE_DU_BIEN_CREE]: id };
}

/** Ce que le formulaire reçoit du brouillon. */
export function sansLeBienCree(donnees: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(donnees).filter(([cle]) => cle !== CLE_DU_BIEN_CREE));
}
