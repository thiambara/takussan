/**
 * ADR-0150 — les racines de clés que lit la table `CLES_PERIMEES` et que leurs écrans composaient en ligne. À part, sans
 * import : un écran, la table et un test les lisent sans tirer un module de requêtes.
 */
export const bailleursKeys = {
  /** Toute lecture des bailleurs : la liste, les choix, les pièces et le départ d'une fiche. */
  all: () => ['owners'] as const,
};
