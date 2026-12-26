/**
 * ADR-0150 — les racines de clés que lit la table `CLES_PERIMEES` et que leurs écrans composaient en ligne. À part, sans
 * import : un écran, la table et un test les lisent sans tirer un module de requêtes.
 */
export const bailleursKeys = {
  /** Toute lecture des bailleurs : la liste, les choix, les pièces et le départ d'une fiche. */
  all: () => ['owners'] as const,
};

export const biensKeys = {
  /** Toute lecture de biens : recherches, filtres, calendriers, boosts. */
  all: () => ['properties'] as const,
};

export const clientsKeys = {
  /** Toute lecture de clients : recherches, étape proposée, relances et suggestions de la journée. */
  all: () => ['customers'] as const,
  /** Le pipeline : colonnes, listes, statistiques. */
  pipeline: () => ['crm-pipeline'] as const,
  /** Les blocs CRM d'une fiche : activité, éléments liés, biens rapprochés. */
  crm: (id: number) => ['agent-crm', 'customer', id] as const,
  /** Le fil d'une fiche. */
  fil: (id: number) => ['customer-timeline', id] as const,
};

/** Ce que le formulaire de bail propose et relit seul. */
export const choixDuBailKeys = {
  biens: () => ['leases', 'property-options'] as const,
  bienNomme: (id: number) => ['leases', 'bien-nomme', id] as const,
  clients: () => ['leases', 'customer-options'] as const,
  client: (id: number) => ['leases', 'customer', id] as const,
};
