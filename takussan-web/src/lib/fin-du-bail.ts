/**
 * TCK-4060 (P360.04) — jusqu'à quand court vraiment un bail : en préavis, la date de sortie ; résilié, le jour de la
 * résiliation ; sinon le terme du contrat. `null` : sans terme. Même règle que `BauxEnCours::finEffective` côté API.
 */
export function finDuBail(bail: {
  readonly status?: string | null;
  readonly end_date?: string | null;
  readonly early_termination_effective_date?: string | null;
  readonly terminated_at?: string | null;
}): string | null {
  const terme = bail.end_date ?? null;
  if (bail.status === 'terminating') return bail.early_termination_effective_date ?? terme;
  if (bail.status === 'terminated') return bail.terminated_at ?? terme;
  return terme;
}
