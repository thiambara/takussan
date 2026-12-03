import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * TCK-3066 (audit 12, chantier D) — une section de la colonne droite de la fiche : une carte, son titre sur une bande
 * de 44 px, le contenu dessous. « Le bien », « Le lieu », « L’annonceur », « Rapprochements », « Provenances ».
 */
export function SectionDeFiche({ titre, compte, children, className, testId, id }: {
  readonly titre: ReactNode;
  readonly compte?: number;
  readonly children: ReactNode;
  readonly className?: string;
  readonly testId?: string;
  readonly id?: string;
}) {
  return (
    <section aria-labelledby={id} className={cn('rounded-xl border bg-card', className)} data-testid={testId}>
      <h2 id={id} className="flex h-11 items-center gap-2 border-b px-4 text-sm font-semibold text-foreground">
        {titre}
        {compte !== undefined ? <span className="font-normal text-muted-foreground">({compte})</span> : null}
      </h2>
      <div className="p-4">{children}</div>
    </section>
  );
}
