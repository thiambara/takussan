'use client';

import { useState } from 'react';

import { codeMetierDe } from '@/lib/api';

/** P367 — le refus d'un accord donné sur un contenu qui a changé (`App\Support\VersionLue`). */
export const VERSION_CHANGEE = 'common.changed_since_read';

/**
 * P367 (ADR-0153, amendement du 2026-12-27) — la version que la personne a eue à l'écran en ARRIVANT, à renvoyer avec
 * sa signature. Une relecture en fond (retour sur l'onglet) change la page sans le dire : la version courante
 * laisserait signer un texte jamais lu.
 *
 * `figee` est faux tant que la personne peut encore modifier elle-même le contenu (un brouillon) : sa version suit alors.
 * `relire()` après un refus, ou après son propre changement : elle sait, la version courante vaut.
 */
export function useVersionLue(courante: string | null | undefined, figee: boolean): { readonly version: string | undefined; readonly relire: () => void } {
  const [lue, setLue] = useState<string | null>(null);
  const [suivre, setSuivre] = useState(false);
  if (figee && !suivre && lue === null && courante) setLue(courante);
  return {
    version: (figee && !suivre ? (lue ?? courante) : courante) ?? undefined,
    relire: () => setSuivre(true),
  };
}

export function versionChangee(erreur: unknown): boolean {
  return codeMetierDe(erreur) === VERSION_CHANGEE;
}
