'use client';

import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * TCK-3072 — les petites pièces de la page Santé, reprises du RÉSULTAT de la maquette `console-f13-sante` (jamais de
 * son code) : pastille d'état, point d'un service, tête de section, nom technique.
 */

export type TonDeSante = 'neutre' | 'succes' | 'alerte' | 'danger';

/** Une pastille de 22 px : `Dégradé`, `Sûre à rejouer`, `En retard de 6 h`… — `point` la précède d'un rond. */
export function Pastille({
  ton = 'neutre',
  point,
  children,
  className,
  ...reste
}: {
  readonly ton?: TonDeSante;
  readonly point?: boolean;
  readonly children: ReactNode;
  readonly className?: string;
  readonly 'data-testid'?: string;
}) {
  return (
    <span
      data-ton={ton}
      className={cn(
        'inline-flex h-[1.375rem] flex-none items-center gap-1 rounded-full px-2 text-detail leading-normal font-medium whitespace-nowrap',
        ton === 'neutre' && 'bg-foreground/[0.07] text-encre-douce',
        ton === 'succes' && 'bg-success/12 text-success',
        ton === 'alerte' && 'bg-warning/12 text-warning',
        ton === 'danger' && 'bg-destructive/10 text-destructive',
        className,
      )}
      {...reste}
    >
      {point ? (
        <span
          aria-hidden="true"
          className={cn('size-1.5 rounded-full', ton === 'alerte' ? 'bg-warning' : ton === 'danger' ? 'bg-destructive' : ton === 'succes' ? 'bg-success' : 'bg-current')}
        />
      ) : null}
      {children}
    </span>
  );
}

/** Le point d'état d'un service : vert, ambre (dégradé), rouge (en panne). */
export function PointEtat({ ton, className }: { readonly ton: TonDeSante; readonly className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block size-2 flex-none rounded-full',
        ton === 'succes' ? 'bg-success' : ton === 'alerte' ? 'bg-warning' : ton === 'danger' ? 'bg-destructive' : 'bg-foreground/25',
        className,
      )}
    />
  );
}

/** La tête d'une section : titre de 15 px, ligne d'aide, action à droite. */
export function TeteSection({
  titre,
  aide,
  action,
  className,
}: {
  readonly titre: ReactNode;
  readonly aide?: ReactNode;
  readonly action?: ReactNode;
  readonly className?: string;
}) {
  return (
    <div className={cn('mb-2.5 flex items-end gap-3', className)}>
      <div className="min-w-0 flex-1">
        <h2 className="text-[0.9375rem] font-semibold text-foreground">{titre}</h2>
        {aide ? <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">{aide}</p> : null}
      </div>
      {action ? <div className="flex flex-none items-center gap-2 text-[0.8125rem] font-medium">{action}</div> : null}
    </div>
  );
}

/** Le nom technique, en petit et en gris sous le nom lisible. */
export function NomTechnique({
  children,
  className,
  ...reste
}: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly 'data-testid'?: string;
}) {
  return (
    <span className={cn('block truncate font-mono text-[0.6875rem] leading-tight text-muted-foreground', className)} {...reste}>
      {children}
    </span>
  );
}
