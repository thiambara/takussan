'use client';

import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface BarreDeDecisionProps {
  /**
   * `repos` : la phrase d'état et les verbes (« Rejeter… » · « Vérifier… ») ; `confirmer` : la conséquence en une
   * ligne, « Annuler » et le verbe — teinte de succès ; `deplier` : un contenu (le motif d'un rejet) au-dessus de la
   * ligne d'actions.
   */
  readonly mode?: 'repos' | 'confirmer' | 'deplier';
  /** La phrase de la ligne : l'état du dossier, ou la conséquence du verbe. */
  readonly message?: ReactNode;
  /** Une icône avant la phrase (mode `confirmer`). */
  readonly icone?: ReactNode;
  /** Ce que le mode `deplier` montre au-dessus de la ligne (titre, jetons, champ). */
  readonly contenu?: ReactNode;
  /** Les boutons, déjà jugés par `<Geste>` : un verbe absent n'est pas rendu. */
  readonly actions?: ReactNode;
  readonly className?: string;
  readonly 'data-testid'?: string;
}

/**
 * TCK-3085 (décision 3b de la famille 9) — **la barre de décision collante** d'un dossier à décider : le KYC (TCK-3085)
 * et les passages en agence (TCK-3086) en partagent la forme.
 *
 * Elle colle au bas de son conteneur de défilement (`sticky bottom-0`) : au bureau, le bas du panneau ; au téléphone,
 * le bas de l'écran du dossier, au-dessus de la barre d'onglets de la coque. Elle ne porte aucun geste ni aucune
 * requête : l'appelant y pose ses verbes (`<Geste>` compris) et décide du mode. Au téléphone, ses boutons font 44 px
 * au moins (`max-md:h-11`, posé par l'appelant sur les `Button` ou hérité de la portée).
 */
export function BarreDeDecision({ mode = 'repos', message, icone, contenu, actions, className, ...reste }: BarreDeDecisionProps) {
  return (
    <div
      className={cn('sticky bottom-0 z-10 border-t border-border bg-card/95 px-4 py-3 backdrop-blur-sm lg:px-5', className)}
      data-testid={reste['data-testid'] ?? 'barre-de-decision'}
      data-mode={mode}
    >
      <div
        className={cn(
          'rounded-lg border px-4 py-3',
          mode === 'confirmer' ? 'border-success/30 bg-success/[0.07]' : 'border-border bg-card',
          mode === 'deplier' && 'space-y-3 py-3.5',
        )}
      >
        {mode === 'deplier' && contenu ? contenu : null}
        <div className="flex flex-wrap items-center gap-3 max-md:[&>[data-actions]]:w-full">
          {icone ? <span className="flex-none">{icone}</span> : null}
          {message ? (
            <div className={cn('min-w-0 flex-1 leading-snug', mode === 'confirmer' ? 'text-sm text-foreground' : 'text-sm text-muted-foreground')}>
              {message}
            </div>
          ) : (
            <span className="flex-1" />
          )}
          {actions ? (
            <div data-actions="" className="flex flex-none items-center gap-2 max-md:[&>*]:flex-1">
              {actions}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
