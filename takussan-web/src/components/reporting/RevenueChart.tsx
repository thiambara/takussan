'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { fetchAdminReportRevenue } from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';
import type { ReportPeriod, RevenueRow } from '@/types/super-admin';

import { avecLesAutresDevises } from './autres-devises';
import { useDeclarerExport } from './ExportDuRapport';
import { useLibelleDeMois } from './mois';
import { ReportError } from './ReportError';
import { ReportWindowControls } from './ReportWindowControls';
import { parametresFenetre, type FenetreRapport, type GranulariteRapport } from './window';

/** La granularité est déclarée UNE fois : la requête et l'export la lisent toutes deux ici. */
const GRANULARITE: GranulariteRapport = 'month';

/** La donnée porte la CLÉ, le rendu la résout (patron TCK-286). */
const PERIODS: readonly ReportPeriod[] = ['3m', '6m', '12m'];

/**
 * TCK-3047 — **le revenu de la plateforme**, ventilé : commissions sur les flux et abonnements, empilés par mois ; la
 * table dessous (Mois · Commissions · Abonnements · Crédits vendus · Revenu · Sur le mois précédent). Le revenu d'un
 * mois est celui de l'API (`revenue`), jamais une somme faite ici. Avant : le seul MRR, 65 fois moins que les
 * commissions.
 */
export function RevenueChart() {
  const t = useTranslations('reporting');
  const fmt = useFormatteurs();
  const [fenetre, setFenetre] = useState<FenetreRapport>({ period: '12m' });
  const parametres = parametresFenetre(fenetre);
  // L'export porte EXACTEMENT la fenêtre affichée — même source que la requête.
  useDeclarerExport('revenue', { granularity: GRANULARITE, ...parametres });

  const query = useQuery({
    queryKey: ['super-admin', 'reports', 'revenue', parametres],
    queryFn: () => fetchAdminReportRevenue({ granularity: GRANULARITE, ...parametres }),
  });

  const rows = query.data?.data.rows ?? [];
  const montantCourt = (montant: string | number | null) => fmt.montantCourt(Number(montant ?? 0));
  const dernier = rows.at(-1);

  return (
    <div className="space-y-4">
      {/* Clôture 2026-12-04 — la maquette du téléphone n'a ni la période ni l'en-tête de la carte : la courbe seule. */}
      <div className="flex flex-wrap items-center gap-3 max-md:hidden">
        <ReportWindowControls fenetre={fenetre} onFenetreChange={setFenetre} periodes={PERIODS} />
      </div>

      {query.isLoading ? (
        <Skeleton className="h-72 rounded-xl" />
      ) : query.error ? (
        <ReportError erreur={query.error} onReset={() => setFenetre({ period: '12m' })} onRetry={() => void query.refetch()} />
      ) : (
        <>
          {/* Maquette : une carte bordée, 20 px de marge intérieure (et non la carte de l’interface, son anneau et son écart). */}
          <div className="rounded-xl border border-border bg-card p-4 lg:p-5">
              <div className="mb-4 flex flex-wrap items-start gap-x-4 gap-y-2 max-md:hidden">
                <div className="min-w-0 flex-1">
                  <p className="text-[0.9375rem] font-semibold">{t('revenue.title', { count: rows.length })}</p>
                  <p className="mt-0.5 text-ui text-muted-foreground">
                    {t.rich('revenue.intro', {
                      montant: montantCourt(dernier?.subscriptions ?? 0),
                      terme: (morceau) => (
                        <Tooltip>
                          <TooltipTrigger
                            render={<button type="button" />}
                            className="cursor-help underline decoration-dotted underline-offset-2"
                          >
                            {morceau}
                          </TooltipTrigger>
                          <TooltipContent>{t('revenue.mrrTip')}</TooltipContent>
                        </Tooltip>
                      ),
                    })}
                  </p>
                </div>
                <Legende />
              </div>
              <BarresEmpilees rows={rows} />
          </div>
          <TableDuRevenu rows={rows} />
        </>
      )}
    </div>
  );
}

function Legende() {
  const t = useTranslations('reporting.revenue.legend');
  const items: readonly (readonly [string, string])[] = [
    ['bg-primary/25', t('commissions')],
    ['bg-accent', t('subscriptions')],
    ['bg-muted-foreground/30', t('creditsNone')],
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.75rem] text-muted-foreground">
      {items.map(([couleur, libelle]) => (
        <span key={libelle} className="flex items-center gap-1.5">
          <span className={cn('size-2.5 rounded-sm', couleur)} aria-hidden="true" />
          {libelle}
        </span>
      ))}
    </div>
  );
}

/** Paliers « ronds » de l'axe : 0 et quatre graduations au-dessus du plus grand revenu. */
function paliers(max: number): number[] {
  if (max <= 0) return [0];
  const brut = max / 4;
  const puissance = 10 ** Math.floor(Math.log10(brut));
  const pas = [1, 2, 2.5, 5, 10].map((m) => m * puissance).find((p) => p >= brut) ?? brut;
  return [0, pas, pas * 2, pas * 3, pas * 4];
}

/**
 * Les barres empilées (commissions en bas, abonnements au-dessus) : l'axe en HTML, les formes en SVG étiré — le texte
 * ne se déforme pas (patron de `BarChart`, TCK-532). Chaque colonne a son nom accessible, valeurs comprises.
 */
function BarresEmpilees({ rows }: { readonly rows: readonly RevenueRow[] }) {
  const t = useTranslations('reporting');
  const fmt = useFormatteurs();
  const libelleDeMois = useLibelleDeMois();
  const montantCourt = (montant: string | number) => fmt.montantCourt(Number(montant));
  const abrege = (v: number) => (v === 0 ? '0' : fmt.montantAbrege(v));

  if (rows.length === 0) return null;
  const max = Math.max(...rows.map((r) => Number(r.revenue)));
  const graduations = paliers(max);
  const haut = graduations.at(-1) || 1;
  const n = rows.length;
  const largeur = 1000 / n;
  const y = (v: number) => 1000 - (v / haut) * 1000;

  return (
    <figure aria-label={t('revenue.chartAria', { count: n })} data-testid="revenu-empile">
      <div className="relative flex h-56 lg:h-60">
        <div className="relative w-14 flex-none" aria-hidden="true">
          {graduations.map((p) => (
            <span
              key={p}
              className="absolute right-2 -translate-y-1/2 text-[0.6875rem] whitespace-nowrap text-muted-foreground tabular-nums"
              style={{ top: `${100 - (p / haut) * 100}%` }}
            >
              {abrege(p)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          {graduations.map((p) => (
            <span
              key={p}
              className={cn('absolute inset-x-0 h-px', p === 0 ? 'bg-border' : 'bg-border/60')}
              style={{ top: `${100 - (p / haut) * 100}%` }}
              aria-hidden="true"
            />
          ))}
          <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden="true">
            {rows.map((r, i) => {
              const commissions = Number(r.commissions);
              const abonnements = Number(r.subscriptions);
              const x = i * largeur + largeur * 0.2;
              const l = largeur * 0.6;
              return (
                <g key={r.bucket} className={r.partial ? 'opacity-60' : undefined}>
                  <rect x={x} width={l} y={y(commissions)} height={1000 - y(commissions)} className="fill-primary/25" />
                  <rect x={x} width={l} y={y(commissions + abonnements)} height={y(commissions) - y(commissions + abonnements)} className="fill-accent" />
                  {/* Le haut de la colonne, au trait du revenu de la maquette. */}
                  <rect x={x} width={l} y={y(commissions + abonnements)} height={commissions + abonnements > 0 ? 6 : 0} className="fill-primary" />
                </g>
              );
            })}
          </svg>
          <ol className="absolute inset-0 flex">
            {rows.map((r) => (
              <li
                key={r.bucket}
                className="h-full flex-1"
                aria-label={t('revenue.pointAria', {
                  mois: libelleDeMois(r.bucket),
                  revenu: avecLesAutresDevises(r.revenue, r.other_currencies, 'commissions', fmt.montantCourt),
                  commissions: avecLesAutresDevises(r.commissions, r.other_currencies, 'commissions', fmt.montantCourt),
                  abonnements: montantCourt(r.subscriptions),
                })}
              />
            ))}
          </ol>
        </div>
      </div>
      <div
        className="mt-2 ml-14 grid text-center text-[0.6875rem] text-muted-foreground"
        style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
        aria-hidden="true"
      >
        {rows.map((r, i) => (
          // Au téléphone, une étiquette sur deux : douze mois ne tiennent pas en 340 px.
          <span key={r.bucket} className={cn('truncate', i === n - 1 && 'font-semibold text-foreground', i % 2 === 1 && i !== n - 1 && 'max-sm:invisible')}>
            {libelleDeMois(r.bucket).replace(/\s\d{4}$/, '')}
          </span>
        ))}
      </div>
    </figure>
  );
}

function TableDuRevenu({ rows }: { readonly rows: readonly RevenueRow[] }) {
  const t = useTranslations('reporting');
  const fmt = useFormatteurs();
  const libelleDeMois = useLibelleDeMois();
  const montantCourt = (montant: string | number) => fmt.montantCourt(Number(montant));

  if (rows.length === 0) return null;
  // Le plus récent d'abord ; la variation se lit sur le mois d'avant dans la série rendue par l'API.
  const lignes = rows.map((row, i) => ({ row, avant: i > 0 ? rows[i - 1] : null })).reverse();

  return (
    // Maquette : la table de la famille Argent — en-têtes de 36 px en petites capitales, lignes de 40 px, colonnes
    // chiffrées à largeur fixe, le mois en cours surligné.
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full min-w-[53.75rem] table-fixed border-separate border-spacing-0 text-ui [&_td]:h-[2.5rem] [&_td]:truncate [&_td]:border-b [&_td]:border-border [&_td]:px-3 [&_td]:py-0 [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th]:h-[2.25rem] [&_th]:border-b [&_th]:border-border [&_th]:px-3 [&_th]:py-0 [&_th]:text-[0.6875rem] [&_th]:font-semibold [&_th]:tracking-[0.05em] [&_th]:text-muted-foreground [&_th]:uppercase [&_th:first-child]:pl-4 [&_th:last-child]:pr-4">
          <thead>
            <tr>
              <th className="text-left">{t('revenue.table.month')}</th>
              <th className="w-[9.375rem] text-right">{t('revenue.table.commissions')}</th>
              <th className="w-[8.125rem] text-right">{t('revenue.table.subscriptions')}</th>
              <th className="w-[8.125rem] text-right">{t('revenue.table.credits')}</th>
              <th className="w-[9.375rem] text-right">{t('revenue.table.revenue')}</th>
              <th className="w-[10.625rem] text-right">{t('revenue.table.variation')}</th>
            </tr>
          </thead>
          <tbody>
            {lignes.map(({ row, avant }) => {
              const base = avant ? Number(avant.revenue) : 0;
              const variation = avant && base > 0 ? Math.round(((Number(row.revenue) - base) / base) * 100) : null;
              const mois = libelleDeMois(row.bucket);
              return (
                <tr key={row.bucket} className={cn(row.partial && 'bg-primary/6 [&>td:first-child]:shadow-[inset_2px_0_0_var(--primary)]')}>
                  <td className={cn('whitespace-nowrap text-foreground', row.partial && 'font-semibold')}>
                    {row.partial ? t('chart.bucketPartial', { bucket: mois, days: row.days }) : mois}
                  </td>
                  <td className="text-right tabular-nums">{avecLesAutresDevises(row.commissions, row.other_currencies, 'commissions', fmt.montantCourt)}</td>
                  <td className={cn('text-right tabular-nums', Number(row.subscriptions) === 0 && 'text-muted-foreground')}>
                    {montantCourt(row.subscriptions)}
                  </td>
                  <td className="text-right text-muted-foreground tabular-nums">
                    {row.credits_sold === null ? t('revenue.creditsNone') : montantCourt(row.credits_sold)}
                  </td>
                  <td className="text-right font-semibold tabular-nums">{avecLesAutresDevises(row.revenue, row.other_currencies, 'commissions', fmt.montantCourt)}</td>
                  <td className={cn('text-right tabular-nums', variation !== null && variation > 0 ? 'text-success' : 'text-muted-foreground')}>
                    {variation === null ? '—' : `${variation > 0 ? '+' : variation < 0 ? '−' : ''}${fmt.nombre(Math.abs(variation))} %`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
    </div>
  );
}
