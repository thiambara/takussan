'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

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
  /**
   * Lot fidélité 5 — la phrase porte une RAISON (« KYC non vérifié : l'approbation attend ») : au téléphone, au repos,
   * elle reste visible. Sans elle, la phrase n'y est lue qu'aux lecteurs d'écran, sauf si un verbe est désactivé.
   */
  readonly raison?: boolean;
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
export function BarreDeDecision({ mode = 'repos', message, icone, contenu, actions, raison = false, className, ...reste }: BarreDeDecisionProps) {
  // Lot fidélité 5 — un verbe désactivé sans raison visible est une régression d'usage : au téléphone, au repos, la
  // phrase ne passe en `sr-only` que si TOUS les verbes rendus sont actifs (le cas que dessine la maquette). Lu sur le
  // DOM, car les verbes arrivent enveloppés (`<Geste>`), et suivi : `disabled` change sans que la barre se rende.
  const refActions = useRef<HTMLDivElement>(null);
  const [verbeBloque, setVerbeBloque] = useState(false);
  useLayoutEffect(() => {
    const noeud = refActions.current;
    if (!noeud) {
      setVerbeBloque(false);
      return;
    }
    const lire = () => setVerbeBloque(noeud.querySelector('button:disabled, [aria-disabled="true"]') !== null);
    lire();
    const observateur = new MutationObserver(lire);
    observateur.observe(noeud, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'aria-disabled'] });
    return () => observateur.disconnect();
  }, [actions]);
  const phraseCachee = mode === 'repos' && !raison && !verbeBloque;
  return (
    <div
      className={cn(
        'sticky bottom-0 z-10 border-t border-border bg-card/95 px-4 py-3 backdrop-blur-sm lg:px-5',
        // Lot fidélité 5 (TCK-3086) — au téléphone, au repos, la barre `bas` des maquettes (`EcranConsole`, `BarreTel`) :
        // fond `card` plein, les deux verbes à parts égales, 44 px, 15 px / 500, rayon `md`, sans encadré intérieur ni
        // phrase (lue aux lecteurs d'écran). Avant : 14 px / 600 sur 158 px de large, dans un encadré bordé.
        mode === 'repos' &&
          'max-md:bg-card max-md:backdrop-blur-none max-md:[&_[data-actions]_button]:h-11 max-md:[&_[data-actions]_button]:rounded-md max-md:[&_[data-actions]_button]:px-4 max-md:[&_[data-actions]_button]:text-corps max-md:[&_[data-actions]_button]:leading-normal max-md:[&_[data-actions]_button]:font-medium',
        className,
      )}
      data-testid={reste['data-testid'] ?? 'barre-de-decision'}
      data-mode={mode}
    >
      <div
        className={cn(
          'rounded-lg border px-4 py-3',
          mode === 'confirmer' ? 'border-success/30 bg-success/[0.07]' : 'border-border bg-card',
          mode === 'deplier' && 'space-y-3 py-3.5',
          mode === 'repos' && 'max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:p-0',
        )}
      >
        {mode === 'deplier' && contenu ? contenu : null}
        <div className="flex flex-wrap items-center gap-3 max-md:[&>[data-actions]]:w-full">
          {icone ? <span className="flex-none">{icone}</span> : null}
          {message ? (
            <div
              className={cn(
                'min-w-0 flex-1 leading-snug',
                mode === 'confirmer' ? 'text-sm text-foreground' : 'text-sm text-muted-foreground',
                phraseCachee && 'max-md:sr-only',
              )}
              data-phrase-de-la-barre=""
              data-visible-au-telephone={phraseCachee ? undefined : ''}
            >
              {message}
            </div>
          ) : (
            <span className="flex-1" />
          )}
          {actions ? (
            <div ref={refActions} data-actions="" className="flex flex-none items-center gap-2 max-md:[&>*]:flex-1">
              {actions}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
