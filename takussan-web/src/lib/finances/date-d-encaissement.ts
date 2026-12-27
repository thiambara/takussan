/**
 * P324.05 (TCK-3760) — la date d'un encaissement range l'argent dans un mois de recettes et de relevé. Celle du jour se
 * propose, visible ; pour une échéance due depuis plus d'un mois, elle serait presque toujours fausse : l'agence la saisit.
 */
export function echeanceAncienne(dueLe: string | null | undefined, aujourdhui: string): boolean {
  if (!dueLe) return false;
  const [a, m, j] = aujourdhui.split('-').map(Number);
  // Le même jour du mois précédent, ramené au dernier jour de ce mois s'il n'y existe pas.
  const dernierJour = new Date(Date.UTC(a, m - 1, 0)).getUTCDate();
  const ilYAUnMois = new Date(Date.UTC(a, m - 2, Math.min(j, dernierJour))).toISOString().slice(0, 10);
  return dueLe.slice(0, 10) < ilYAUnMois;
}

export function dateProposee(dueLe: string | null | undefined, aujourdhui: string): string {
  return echeanceAncienne(dueLe, aujourdhui) ? '' : aujourdhui;
}

/** Ce qui part : rien pour le jour même, que l'API horodate à l'instant (son défaut). */
export function dateEnvoyee(date: string, aujourdhui: string): { readonly paid_at?: string } {
  return date === aujourdhui ? {} : { paid_at: date };
}

/** Aujourd'hui à Dakar (`AAAA-MM-JJ`). Dakar vit en UTC toute l'année (GMT, sans heure d'été). */
export function aujourdhuiADakar(maintenant: Date = new Date()): string {
  return maintenant.toISOString().slice(0, 10);
}
