'use client';

import { useState, type ReactNode } from 'react';

interface AssistantOuRefusProps {
  /** Ce que la page montre quand la limite d'annonces est atteinte ; `null` : l'assistant est ouvert. */
  readonly refus: ReactNode;
  readonly children: ReactNode;
}

/**
 * TCK-3678 (P316.03) — la limite d'annonces se juge à l'ENTRÉE. Publier la dernière annonce permise fait relire la page
 * par le serveur (`revalidatePath` de l'action), qui la rend alors avec le refus : l'assistant se démontait au milieu de
 * sa propre fin d'envoi, et la fiche ne s'ouvrait plus. Une fois ouvert, il reste jusqu'au départ.
 */
export function AssistantOuRefus({ refus, children }: AssistantOuRefusProps) {
  const [ouvert, setOuvert] = useState(refus === null);
  if (refus === null && !ouvert) setOuvert(true);
  return ouvert ? children : refus;
}
