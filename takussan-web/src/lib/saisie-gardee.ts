/**
 * TCK-4083 (P383) — ce qu'une personne avait saisi quand un bouton l'envoie se connecter : gardé dans
 * l'onglet le temps du détour, rendu au retour. Jamais dans l'adresse. Au-delà d'une heure, ce n'est plus
 * le même geste : la saisie est oubliée.
 */
const PREFIXE = 'takussan:saisie:';
const DUREE_MS = 60 * 60 * 1000;

export function garderLaSaisie(cle: string, saisie: Record<string, unknown>): void {
  try {
    window.sessionStorage.setItem(PREFIXE + cle, JSON.stringify({ le: Date.now(), saisie }));
  } catch {
    // Stockage indisponible (bloqué, plein) : la saisie est à refaire, comme avant.
  }
}

/** La saisie gardée sous cette clé, sans l'oublier ; `null` s'il n'y en a pas ou si elle est périmée. */
export function lireLaSaisie(cle: string): Record<string, unknown> | null {
  try {
    const garde = JSON.parse(window.sessionStorage.getItem(PREFIXE + cle) ?? 'null') as { le?: unknown; saisie?: unknown } | null;
    if (garde === null || typeof garde.le !== 'number' || Date.now() - garde.le > DUREE_MS) return null;
    return typeof garde.saisie === 'object' && garde.saisie !== null ? (garde.saisie as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function oublierLaSaisie(cle: string): void {
  try {
    window.sessionStorage.removeItem(PREFIXE + cle);
  } catch {
    // Rien à oublier.
  }
}

/** Le champ texte d'une saisie gardée, `''` s'il n'y est pas. */
export function texteGarde(saisie: Record<string, unknown> | null, champ: string): string {
  const valeur = saisie?.[champ];
  return typeof valeur === 'string' ? valeur : '';
}
