import NextLink from 'next/link';
import { ChevronRight } from 'lucide-react';

import { cheminLocalise } from '@/i18n/routing';
import type { MaillonDuFil } from '@/lib/fil-d-ariane';
import type { LangueDeGuide } from '@/lib/guides/langues';

/** Le fil d'Ariane affiché — les MÊMES maillons que le `BreadcrumbList` (`maillonsDuGuide`). */
export function FilDuGuide({ maillons, langue, libelle }: { readonly maillons: readonly MaillonDuFil[]; readonly langue: LangueDeGuide; readonly libelle: string }) {
  return (
    <nav aria-label={libelle} className="text-sm text-muted-foreground">
      <ol className="flex flex-wrap items-center gap-1">
        {maillons.map((m, i) => (
          <li key={m.libelle} className="inline-flex min-w-0 items-center gap-1">
            {i > 0 ? <ChevronRight className="size-3.5 flex-none" aria-hidden="true" /> : null}
            {m.href ? (
              <NextLink href={cheminLocalise(m.href, langue)} className="underline-offset-4 hover:text-foreground hover:underline">
                {m.libelle}
              </NextLink>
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
