'use client';

import type { ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';

import { cn } from '@/lib/utils';

/**
 * TCK-3095 — les contrôles du labo : titre de section, curseur, segments. Chrome hors charte (ADR-0146 § 4) : zinc,
 * aucun jeton lu.
 */

export const FOCUS = 'focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none';

interface TitreDeSectionProps {
  readonly id: string;
  readonly children: ReactNode;
  /** Le bouton « Rétablir » de la section, montré seulement quand elle a quitté la charte. */
  readonly retablir?: { readonly libelle: string; readonly actif: boolean; readonly surClic: () => void };
}

export function TitreDeSection({ id, children, retablir }: TitreDeSectionProps) {
  return (
    <div className="mb-2 flex min-h-6 items-center justify-between gap-2 px-0.5">
      <h2 id={id} className="text-[0.6875rem] font-semibold tracking-[0.08em] text-zinc-400 uppercase">
        {children}
      </h2>
      {retablir?.actif && (
        <button
          type="button"
          onClick={retablir.surClic}
          className={cn('flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[0.6875rem] text-zinc-400 hover:bg-white/8 hover:text-zinc-100', FOCUS)}
        >
          <RotateCcw className="size-3" aria-hidden />
          {retablir.libelle}
        </button>
      )}
    </div>
  );
}

interface CurseurProps {
  readonly id: string;
  readonly libelle: string;
  readonly valeur: number;
  readonly bornes: { readonly min: number; readonly max: number; readonly pas: number };
  /** La valeur lisible, à droite du libellé. */
  readonly affichage: string;
  /** La valeur de la charte : un repère sous le curseur, et le double-clic y revient. */
  readonly neutre: number;
  readonly surChangement: (valeur: number) => void;
}

export function Curseur({ id, libelle, valeur, bornes, affichage, neutre, surChangement }: CurseurProps) {
  const repere = ((neutre - bornes.min) / (bornes.max - bornes.min)) * 100;
  const modifie = valeur !== neutre;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[0.75rem] text-zinc-300">
          {libelle}
        </label>
        <output htmlFor={id} className={cn('font-mono text-[0.6875rem] tabular-nums', modifie ? 'text-zinc-100' : 'text-zinc-500')}>
          {affichage}
        </output>
      </div>
      <div className="relative">
        <input
          id={id}
          type="range"
          min={bornes.min}
          max={bornes.max}
          step={bornes.pas}
          value={valeur}
          onChange={(e) => surChangement(Number(e.target.value))}
          onDoubleClick={() => surChangement(neutre)}
          className={cn('relative z-10 h-4 w-full cursor-pointer accent-white', FOCUS)}
        />
        <span
          className="pointer-events-none absolute top-1/2 h-2.5 w-px -translate-y-1/2 bg-white/25"
          style={{ left: `${repere}%` }}
          aria-hidden
        />
      </div>
    </div>
  );
}

interface SegmentsProps<T extends string> {
  readonly libelle: string;
  readonly options: readonly { readonly valeur: T; readonly libelle: string; readonly apercu?: ReactNode }[];
  readonly valeur: T | null;
  readonly surChangement: (valeur: T) => void;
}

export function Segments<T extends string>({ libelle, options, valeur, surChangement }: SegmentsProps<T>) {
  return (
    <div role="radiogroup" aria-label={libelle} className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => {
        const actif = o.valeur === valeur;
        return (
          <button
            key={o.valeur}
            type="button"
            role="radio"
            aria-checked={actif}
            onClick={() => surChangement(o.valeur)}
            className={cn(
              'flex flex-col items-center gap-1.5 rounded-lg px-1 py-2 text-[0.6875rem] font-medium transition-colors',
              actif ? 'bg-white/12 text-zinc-50 ring-1 ring-white/35' : 'bg-white/[0.03] text-zinc-400 ring-1 ring-white/8 hover:bg-white/[0.07] hover:text-zinc-200',
              FOCUS,
            )}
          >
            {o.apercu}
            {o.libelle}
          </button>
        );
      })}
    </div>
  );
}
