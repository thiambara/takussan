/** La durée que l'API réserve à une visite qui n'en porte pas (`VisitSchedulingService::DEFAULT_DURATION_MINUTES`). */
export const DUREE_PAR_DEFAUT_MINUTES = 30;

/**
 * TCK-3869 — la durée qui s'applique à une visite, en minutes : la sienne, sinon celle que l'API réserve à son agent.
 * Tout écran qui dit ou compte une durée la lit ici ; aucun ne se tait sur une visite sans durée.
 */
export function dureeAppliquee(v: { readonly duration_minutes?: number | null }): number {
  return v.duration_minutes && v.duration_minutes > 0 ? v.duration_minutes : DUREE_PAR_DEFAUT_MINUTES;
}
