/**
 * TCK-2943 (ADR-0122) — l'échéance de réponse annoncée au prestataire (`respond_by`), dite comme partout : en heures
 * jusqu'à trois jours, puis en date ; passée, « dépassée ». Indicative : rien ne se passe à l'échéance. `null` :
 * aucune échéance, ou un instant illisible.
 */
export type DelaiDeReponse = { readonly forme: 'depassee' } | { readonly forme: 'sous'; readonly heures: number } | { readonly forme: 'avant' };

export function delaiDeReponse(respondBy: string | null | undefined, maintenant: number): DelaiDeReponse | null {
  if (!respondBy) return null;
  const reste = new Date(respondBy).getTime() - maintenant;
  if (Number.isNaN(reste)) return null;
  if (reste <= 0) return { forme: 'depassee' };
  const heures = Math.ceil(reste / 3_600_000);
  return heures <= 72 ? { forme: 'sous', heures } : { forme: 'avant' };
}
