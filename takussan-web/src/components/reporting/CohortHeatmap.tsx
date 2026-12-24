'use client';

import { useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { EtatDeLecture } from '@/components/admin/super/briques/PageDeConsole';
import { Card, CardContent } from '@/components/ui/card';
import { fetchAdminReportCohorts } from '@/lib/queries/super-admin';

import { useDeclarerExport } from './ExportDuRapport';
import { useLibelleDeMois } from './mois';

/**
 * La fidélité des agences : par mois d'inscription, la part encore active les mois suivants.
 *
 * TCK-3047 — l'API rend une ligne par mois MÊME de taille 0 : `rows.length === 0` n'arrive jamais. L'état vide est
 * donc « toutes les cohortes sont vides » (« Aucune agence inscrite sur les 12 derniers mois. »), et il ne se lit
 * qu'APRÈS l'erreur : une lecture en échec rend « momentanément indisponible », jamais l'état vide (AC6).
 */
export function CohortHeatmap() {
  const t = useTranslations('reporting.cohorts');
  const libelleDeMois = useLibelleDeMois();
  useDeclarerExport('cohorts', { depth: 12 });
  const query = useQuery({
    queryKey: ['super-admin', 'reports', 'cohorts', 12],
    queryFn: () => fetchAdminReportCohorts({ depth: 12 }),
  });

  const rows = query.data?.data.rows ?? [];
  const maxMonths = rows.reduce((acc, row) => Math.max(acc, row.cells.length), 0);
  const vide = rows.every((row) => row.cohort_size === 0);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{t('caption')}</p>
      <EtatDeLecture
        chargement={query.isLoading}
        erreur={query.error}
        donnee={query.data}
        onRetry={() => void query.refetch()}
        lignesDeSquelette={1}
        classeDeLigne="h-96 rounded-xl"
        vide={vide}
        etatVide={<EtatVide titre={t('empty')} indice={t('emptyHint')} />}
      >
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full text-[0.75rem]">
              <thead className="border-b border-border/60 bg-muted/30 text-[0.6875rem] tracking-wide text-muted-foreground uppercase">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">{t('cohort')}</th>
                  <th className="px-3 py-2 text-right font-medium">{t('size')}</th>
                  {Array.from({ length: maxMonths }, (_, i) => (
                    <th key={i} className="px-2 py-2 text-center font-medium">M{i}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.cohort} className="border-b border-border/40 last:border-b-0">
                    <td className="px-3 py-1.5 font-medium whitespace-nowrap text-foreground">{libelleDeMois(row.cohort)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{row.cohort_size}</td>
                    {row.cells.map((cell) => (
                      <td key={cell.month} className="px-1 py-1">
                        <Cell rate={cell.rate} mois={cell.month} />
                      </td>
                    ))}
                    {Array.from({ length: Math.max(0, maxMonths - row.cells.length) }, (_, i) => (
                      <td key={`pad-${i}`} className="px-1 py-1" />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </EtatDeLecture>
    </div>
  );
}

/**
 * L'intensité sort du jeton `--chart-1`, pas d'une couleur écrite à la main (TCK-361) : la valeur
 * en dur — un ambre 217/119/6 posé en canaux rouge-vert-bleu — était étrangère à la charte, et
 * surtout FIGÉE : le bloc sombre de `globals.css` ne pouvait pas l'atteindre, donc la carte de
 * chaleur restait claire en thème sombre. `color-mix` garde la teinte du jeton et n'en fait varier
 * que l'opacité.
 *
 * ⚠ Le récit s'écrit ici en toutes lettres, jamais en syntaxe copiable : un docblock qui montre la
 * forme interdite est exactement la documentation périmée qui fait repousser le motif — et il
 * ferait rougir `couleurs-issues-des-jetons.test.ts`, qui n'exempte pas les commentaires.
 *
 * L'attribut `title` a disparu : il n'était ni atteignable au clavier ni lisible sur mobile, et le
 * taux exact qu'il portait n'existait donc pour presque personne. Il est désormais dans le
 * `aria-label` de la cellule — que la valeur arrondie affichée ne redit pas au dixième près.
 */
function Cell({ rate, mois }: { rate: number | null; mois: number }) {
  const t = useTranslations('reporting.cohorts');

  if (rate === null || rate === undefined) {
    return <div className="h-7 rounded bg-muted/40" aria-label={t('cellEmpty', { month: mois })} />;
  }

  const intensite = Math.max(0.12, rate);

  return (
    <div
      className="flex h-7 items-center justify-center rounded text-[0.6875rem] font-medium tabular-nums text-foreground"
      style={{ backgroundColor: `color-mix(in srgb, var(--chart-1) ${(intensite * 100).toFixed(0)}%, transparent)` }}
      aria-label={t('cellAria', { month: mois, rate: (rate * 100).toFixed(1) })}
    >
      {Math.round(rate * 100)}%
    </div>
  );
}

function EtatVide({ titre, indice }: { titre: string; indice: string }) {
  return (
    <div
      data-testid="cohorts-empty"
      role="status"
      className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center"
    >
      <Users className="size-6 text-muted-foreground" strokeWidth={1.6} aria-hidden="true" />
      <p className="text-[0.9375rem] font-semibold text-foreground">{titre}</p>
      <p className="max-w-lg text-sm text-muted-foreground">{indice}</p>
    </div>
  );
}
