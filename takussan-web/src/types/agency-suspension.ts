/**
 * TCK-3617 — servi par l'API à qui n'est pas de l'agence suspendue du dossier ; `null` ou absent : rien à dire. Les deux
 * coordonnées sont celles de l'assistance Takussan, `null` tant que le réglage de plateforme est vide.
 */
export interface AgencySuspension {
  readonly phone: string | null;
  readonly email: string | null;
}
