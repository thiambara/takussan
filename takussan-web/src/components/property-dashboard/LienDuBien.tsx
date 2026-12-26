'use client';

import Link from 'next/link';
import { useRef, useState, type ReactNode } from 'react';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

/**
 * TCK-3851 — le lien d'un bien, étiré sur sa rangée ou sa carte (`[data-bien]`, en `relative`) : un seul arrêt de
 * tabulation, la case et les boutons passent au-dessus. Comme il couvre tout, c'est lui qui rend, au survol et au
 * focus, ce que la rangée coupe : chaque élément `data-coupe` qui déborde, en entier. `data-coupe` porte le nom de
 * la colonne (vide pour le titre) ; `data-entier`, le texte à dire quand il est abrégé (les initiales de l'agent).
 */
export function LienDuBien({
  id,
  className,
  children,
}: {
  readonly id: number;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const lien = useRef<HTMLAnchorElement>(null);
  const [coupes, setCoupes] = useState<readonly TexteCoupe[]>([]);
  return (
    <Tooltip
      open={coupes.length > 0}
      onOpenChange={(ouvert) => setCoupes(ouvert && lien.current ? textesCoupes(lien.current.closest('[data-bien]')) : [])}
    >
      <TooltipTrigger
        render={
          <Link
            ref={lien}
            href={`/app/properties/${id}`}
            className={cn(
              "outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-3 focus-visible:after:ring-ring focus-visible:after:ring-inset",
              className,
            )}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent align="start" className="max-w-96">
        {coupes.map(({ colonne, texte }) => (
          <span key={`${colonne}-${texte}`} className="block">
            {colonne ? <span className="text-background/75">{colonne} </span> : null}
            {texte}
          </span>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}

interface TexteCoupe {
  readonly colonne: string;
  readonly texte: string;
}

function deborde(el: Element): boolean {
  return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
}

/** Ce que la rangée ne montre pas en entier ; rien quand tout se lit. */
function textesCoupes(rangee: Element | null): TexteCoupe[] {
  return [...(rangee?.querySelectorAll<HTMLElement>('[data-coupe]') ?? [])]
    .filter((el) => el.dataset.entier !== undefined || [el, ...el.querySelectorAll('[data-morceau]')].some(deborde))
    .map((el) => ({ colonne: el.dataset.coupe ?? '', texte: el.dataset.entier ?? el.textContent ?? '' }));
}
