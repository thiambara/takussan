/**
 * TCK-3763 (P325.05) — l'heure FIXÉE d'une visite à confirmer est passée : l'API refuse de la confirmer telle quelle
 * (`visit.time_passed`), et l'écran n'offre plus que de choisir une autre heure. Une tranche n'a pas d'heure fixée.
 */
export function heureDeVisitePassee(v: { readonly scheduled_at?: string | null; readonly preferred_window?: string | null }, maintenant: Date = new Date()): boolean {
  if (v.preferred_window || !v.scheduled_at) return false;
  return Date.parse(v.scheduled_at) <= maintenant.getTime();
}

/** La fiche de la visite, ouverte sur le choix d'une autre heure. */
export function lienAutreHeure(id: number): string {
  return `/app/visits/${id}?heure=autre`;
}
