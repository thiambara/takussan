import { ChevronRight } from 'lucide-react';

import { LienLocalise } from '@/components/shared/LienLocalise';
import type { MaillonDuFil } from '@/lib/fil-d-ariane';

/** Le fil d'Ariane affiché de l'indice — les MÊMES maillons que son `BreadcrumbList`. */
export function FilDeLIndice({ maillons, aria }: { readonly maillons: readonly MaillonDuFil[]; readonly aria: string }) {
  return (
    <nav aria-label={aria} className="text-sm text-muted-foreground">
      <ol className="flex flex-wrap items-center gap-1">
        {maillons.map((m, i) => (
          <li key={m.libelle} className="inline-flex min-w-0 items-center gap-1">
            {i > 0 ? <ChevronRight className="size-3.5 flex-none" aria-hidden="true" /> : null}
            {m.href ? (
              <LienLocalise href={m.href} prefetch={false} className="underline-offset-4 hover:text-foreground hover:underline">
                {m.libelle}
              </LienLocalise>
            ) : (
              <span aria-current="page" className="truncate text-foreground">
                {m.libelle}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
