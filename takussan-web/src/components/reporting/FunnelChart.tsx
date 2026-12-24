'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3 } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { EtatDeLecture } from '@/components/admin/super/briques/PageDeConsole';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { fetchAdminReportFunnel } from '@/lib/queries/super-admin';
import type { ReportPeriod } from '@/types/super-admin';

import { useDeclarerExport } from './ExportDuRapport';

/**
 * Les étapes que `reporting.funnel.stages` sait nommer. La table portait les libellés ; elle ne
 * porte plus que le DOMAINE, ce qui préserve le repli d'origine (`?? row.stage`) pour une étape
 * inconnue de l'API — sans lui, `t(row.stage)` rendrait le chemin de la clé.
 */
const STAGES_NOMMEES = new Set<string>(['listings_published', 'bookings_requested', 'bookings_confirmed', 'leases_signed']);

/** La donnée porte la CLÉ, le rendu la résout (patron TCK-286). */
const PERIODS: readonly ReportPeriod[] = ['7d', '30d', '90d', '3m'];

/**
 * TCK-3047 — **le parcours de location, emboîté** : chaque étape ne compte que ce qui vient de l'étape d'avant (API).
 * Les barres sont relatives à la PREMIÈRE étape, le pourcentage se lit d'étape à étape, et la phrase dit « 17 % des
 * annonces publiées mènent à un bail ». L'API rend toujours les quatre étapes : le parcours est vide quand la première
 * l'est (« Aucune annonce publiée sur les 7 derniers jours. »).
 */
export function FunnelChart() {
  const t = useTranslations('reporting');
  const fmt = useFormatteurs();
  const [period, setPeriod] = useState<ReportPeriod>('30d');
  const periodes = PERIODS.map((value) => ({ value, label: t(`periods.${value}`) }));
  useDeclarerExport('funnel', { period });

  const query = useQuery({
    queryKey: ['super-admin', 'reports', 'funnel', period],
    queryFn: () => fetchAdminReportFunnel({ period }),
  });

  const rows = query.data?.data.rows ?? [];
  const premier = rows[0]?.count ?? 0;
  const dernier = rows.at(-1)?.count ?? 0;
  const conversion = query.data?.data.totals.conversion_rate;
  const pct = (v: number) => fmt.nombre(v, { style: 'percent', maximumFractionDigits: 0 });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Select
          value={period}
          onValueChange={(value) => setPeriod((value ?? period) as ReportPeriod)}
          items={periodes as unknown as Array<{ value: string; label: string }>}
        >
          <SelectTrigger className="data-[size=default]:h-9" aria-label={t('filters.periodAria')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {periodes.map((option) => (
              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-ui text-muted-foreground sm:ml-auto">{t('funnel.nested')}</span>
      </div>
      <EtatDeLecture
        chargement={query.isLoading}
        erreur={query.error}
        donnee={query.data}
        onRetry={() => void query.refetch()}
        lignesDeSquelette={1}
        classeDeLigne="h-72 rounded-xl"
        vide={premier === 0}
        etatVide={
          <div
            data-testid="funnel-empty"
            role="status"
            className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center"
          >
            <BarChart3 className="size-6 text-muted-foreground" strokeWidth={1.6} aria-hidden="true" />
            <p className="text-[0.9375rem] font-semibold text-foreground">
              {t('funnel.empty', { periode: t(`periods.${period}`).toLocaleLowerCase() })}
            </p>
            <p className="max-w-md text-sm text-muted-foreground">{t('funnel.emptyHint')}</p>
          </div>
        }
      >
        <Card>
          <CardContent className="p-4 lg:p-5">
            <p className="text-[0.9375rem] font-semibold">
              {t('funnel.sentence', { taux: pct(Number(conversion ?? 0)) })}
              <span className="font-normal text-muted-foreground">
                {' · '}
                {t('funnel.detail', { baux: dernier, annonces: premier })}
              </span>
            </p>
            <ol className="mt-5 space-y-3">
              {rows.map((row, i) => (
                <li key={row.stage} className="grid grid-cols-1 items-center gap-1.5 md:grid-cols-[12.5rem_1fr_11.875rem] md:gap-4">
                  <span className="text-ui font-medium">{STAGES_NOMMEES.has(row.stage) ? t(`funnel.stages.${row.stage}`) : row.stage}</span>
                  <span className="relative h-7 rounded-md bg-muted/60">
                    <span
                      className="absolute inset-y-0 left-0 flex min-w-8 items-center justify-end rounded-md bg-primary pr-2 text-[0.75rem] font-semibold text-primary-foreground tabular-nums"
                      style={{ width: `${premier > 0 ? (row.count / premier) * 100 : 0}%` }}
                    >
                      {fmt.nombre(row.count)}
                    </span>
                  </span>
                  <span className="text-detail text-muted-foreground tabular-nums md:text-right">
                    {i === 0
                      ? t('funnel.start')
                      : row.rate_from_previous === null || row.rate_from_previous === undefined
                        ? '—'
                        : t('funnel.fromPrevious', { taux: pct(row.rate_from_previous) })}
                  </span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </EtatDeLecture>
    </div>
  );
}
