'use client';

import { useEffect, useRef, type ReactNode } from 'react';

import { FormGlobalError } from '@/components/forms/FormError';

interface RefusDansLaSurfaceProps {
  /** Les raisons du refus, déjà traduites. Aucune : rien n'est rendu. */
  readonly raisons: readonly string[];
  /** Ce qui précède les raisons (« L'invitation n'est pas partie »), s'il y a lieu. */
  readonly titre?: ReactNode;
}

/**
 * ADR-0133 § 14 — le refus d'un geste se dit dans la surface où l'on tape, au-dessus de son bouton, et non dans un
 * toast. À poser juste avant le pied d'un dialogue ou d'une feuille ; l'appelant le vide au nouvel essai et à la
 * fermeture.
 *
 * Envoyé par la touche du clavier depuis un champ, le bouton peut être hors de vue : la raison y est ramenée.
 */
export function RefusDansLaSurface({ raisons, titre }: RefusDansLaSurfaceProps) {
  const ref = useRef<HTMLDivElement>(null);
  const texte = raisons.join('\n');
  useEffect(() => {
    if (texte !== '') ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [texte]);

  if (raisons.length === 0) return null;
  return (
    <div ref={ref}>
      <FormGlobalError className="mb-0">
        {titre ? <p className="font-semibold">{titre}</p> : null}
        {raisons.map((raison) => (
          <p key={raison}>{raison}</p>
        ))}
      </FormGlobalError>
    </div>
  );
}

export type { RefusDansLaSurfaceProps };
