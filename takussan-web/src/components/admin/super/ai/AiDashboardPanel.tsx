'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { BarChart3 } from 'lucide-react';

import { EtatDeLecture } from '@/components/admin/super/briques/PageDeConsole';
import { usePeutAgir } from '@/components/admin/super/briques/Geste';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { EmptyState } from '@/components/feedback';
import { DatePicker } from '@/components/ui/date-picker';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TableCell, TableRow } from '@/components/ui/table';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { formaterMontantIa } from '@/lib/format/montant-ia';
import { jourDeLIa, optionsDeLIa, periodeParDefautDeLIa } from '@/lib/queries/super-admin-ia';
import type { AdminAiDashboardResponse, AiDashboardDay, AiEvalBaseline } from '@/types/super-admin';

import { Jauge, partDuPlafond } from './EnTeteDeLIa';
import { MontantIa, libelleMontantIa, useLibelleDUsage } from './pieces';

/**
 * La période de l'onglet Coûts, une liste comme celle du journal d'audit : les 7, 30 ou 90 derniers jours, ou deux
 * dates choisies. « 7 derniers jours » par défaut (maquette `console-f13-ia` a-4) ; les dates ne s'affichent qu'à
 * « Dates choisies ».
 */
type Periode = 'j7' | 'j30' | 'j90' | 'dates';
const PERIODES: readonly Periode[] = ['j7', 'j30', 'j90', 'dates'];
const JOURS_DE_LA_PERIODE: Record<Exclude<Periode, 'dates'>, number> = { j7: 7, j30: 30, j90: 90 };

type LigneAcceptation = AdminAiDashboardResponse['data']['acceptance'][string];

/** Une ligne de la table par jour : la somme des usages du jour. */
interface Jour {
  readonly date: string;
  readonly appels: number;
  readonly cout: string;
}

/** La somme exacte de deux montants d'IA (chaînes décimales, ADR-0086) : sur des entiers, jamais par `Number`. */
export function additionnerMontantsIa(a: string, b: string): string {
  const [ea, da = ''] = a.split('.');
  const [eb, db = ''] = b.split('.');
  const echelle = Math.max(da.length, db.length);
  const somme = (BigInt(ea + da.padEnd(echelle, '0')) + BigInt(eb + db.padEnd(echelle, '0'))).toString().padStart(echelle + 1, '0');
  if (echelle === 0) return somme;
  const decimales = somme.slice(-echelle).replace(/0+$/, '');
  return decimales === '' ? somme.slice(0, -echelle) : `${somme.slice(0, -echelle)}.${decimales}`;
}

/** Les jours de la période, du plus récent au plus ancien : appels et coût sommés sur les usages. */
export function parJour(jours: readonly AiDashboardDay[]): Jour[] {
  const parDate = new Map<string, Jour>();
  for (const ligne of jours) {
    const courant = parDate.get(ligne.date) ?? { date: ligne.date, appels: 0, cout: '0' };
    parDate.set(ligne.date, { date: ligne.date, appels: courant.appels + ligne.calls, cout: additionnerMontantsIa(courant.cout, ligne.cost_usd) });
  }
  return [...parDate.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * TCK-2385 — coût, latence, erreurs par usage et par jour ; le taux d'acceptation des suggestions.
 *
 * TCK-3078 — l'onglet Coûts : la période (Du / Au, au sélecteur de date de l'app), puis la table par JOUR (Jour ·
 * Appels · Part du plafond · Dépensé, F CFA d'abord, dollars en infobulle), puis le reste du tableau de bord d'avant
 * (par jour et par usage, avis des refus du fournisseur, acceptation, références d'évaluation). La dépense du jour est
 * remontée dans le bandeau ; l'évaluation complète est rangée dans Rôles — Coûts n'a plus de bouton primaire.
 */
export function AiDashboardPanel() {
  const t = useTranslations('superAdmin.pages.ai.dashboard');
  const tIa = useTranslations('superAdmin.ia.couts');
  const tConsole = useTranslations('superAdmin.ia');
  const format = useFormatter();
  const fmt = useFormatteurs();
  const libelle = useLibelleDUsage();
  const lecteur = usePeutAgir('platform.ai.view');
  const [choix, setChoix] = useState<Periode>('j7');
  const [dates, setDates] = useState(() => periodeParDefautDeLIa());
  const periode = choix === 'dates' ? dates : { du: jourDeLIa(1 - JOURS_DE_LA_PERIODE[choix]), au: jourDeLIa(0) };
  const query = useQuery(optionsDeLIa.tableau(periode.du, periode.au, lecteur));
  const optionsPeriode = PERIODES.map((v) => ({ value: v, label: tIa(`periodes.${v}`) }));
  const aujourdhui = jourDeLIa(0);

  const nombre = (valeur: number) => fmt.nombre(valeur, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const data = query.data?.data;
  const taux = data?.usd_to_xof;
  const plafond = data?.today.daily_budget_usd ?? null;
  const jours = parJour(data?.days ?? []);
  const totalAppels = jours.reduce((total, j) => total + j.appels, 0);
  const totalCout = jours.reduce((total, j) => additionnerMontantsIa(total, j.cout), '0');
  const libelleDuJour = (date: string) => format.dateTime(new Date(`${date}T00:00:00Z`), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

  const colonnesDesJours: DataTableColumn<Jour>[] = [
    {
      id: 'jour',
      header: tIa('jour'),
      // Le jour en cours : en gras, avec l'heure de la lecture (la dépense du jour bouge encore).
      cell: (j) =>
        j.date === aujourdhui ? (
          <span className="font-semibold">
            {libelleDuJour(j.date)}
            {query.dataUpdatedAt ? <span className="font-normal text-muted-foreground"> {tIa('aHeure', { heure: fmt.heure(query.dataUpdatedAt) })}</span> : null}
          </span>
        ) : (
          libelleDuJour(j.date)
        ),
    },
    { id: 'appels', header: tIa('appels'), align: 'end', className: 'w-[8.75rem]', cell: (j) => <span className="tabular-nums">{fmt.nombre(j.appels)}</span> },
    {
      id: 'part',
      header: tIa('partDuPlafond'),
      className: 'w-[12.5rem]',
      cell: (j) => {
        const part = partDuPlafond(j.cout, plafond);
        return part === null ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <span className="flex items-center gap-2">
            <Jauge part={part} className="w-[5.625rem]" />
            <span className="tabular-nums text-muted-foreground">{part} %</span>
          </span>
        );
      },
    },
    { id: 'depense', header: tIa('depense'), align: 'end', className: 'w-[11.25rem]', cell: (j) => <MontantIa usd={j.cout} taux={taux} /> },
  ];
  // Le total de la période, en pied de la table (maquette a-4 : « Total des 7 jours · N appels »).
  const piedDesJours = (
    <TableRow className="h-[2.75rem] bg-muted/40 hover:bg-muted/40">
      <TableCell colSpan={3} className="px-3 text-right text-[0.8125rem] text-muted-foreground">
        {tIa('total', { count: totalAppels })}
      </TableCell>
      <TableCell className="px-3 text-right text-onglet font-semibold whitespace-nowrap tabular-nums" data-testid="total-de-la-periode">
        <MontantIa usd={totalCout} taux={taux} />
      </TableCell>
    </TableRow>
  );

  const columns: DataTableColumn<AiDashboardDay>[] = [
    { id: 'date', header: t('date'), cell: (row) => libelleDuJour(row.date) },
    { id: 'usage', header: t('usage'), cell: (row) => libelle(row.usage_key) },
    { id: 'calls', header: t('calls'), align: 'end', cell: (row) => <span className="tabular-nums">{row.calls}</span> },
    { id: 'cost', header: t('cost'), align: 'end', cell: (row) => <MontantIa usd={row.cost_usd} taux={taux} /> },
    { id: 'unpriced', header: t('unpricedCalls'), align: 'end', cell: (row) => <span className="tabular-nums">{row.unpriced_calls ?? 0}</span> },
    { id: 'latency', header: t('latency'), align: 'end', cell: (row) => <span className="tabular-nums">{row.avg_duration_ms ?? '—'}</span> },
    { id: 'errors', header: t('errors'), align: 'end', cell: (row) => <span className="tabular-nums">{row.errors}</span> },
    { id: 'refusals', header: t('refusals'), align: 'end', cell: (row) => <span className="tabular-nums">{row.refusals}</span> },
    { id: 'providerRejections', header: t('providerRejections'), align: 'end', cell: (row) => <span className="tabular-nums">{row.provider_rejections}</span> },
  ];
  // TCK-2449 — un fournisseur cassé s'efface derrière le secours : sans cette phrase, rien ne le dirait.
  const refusFournisseur = (data?.days ?? []).reduce((total, row) => total + row.provider_rejections, 0);
  // P274.06 — leur coût vaut zéro dans la table : le dire, sans l'imputer au fournisseur.
  const sansTarif = (data?.days ?? []).some((row) => (row.unpriced_calls ?? 0) > 0);
  const acceptance = Object.entries(data?.acceptance ?? {});
  const baselines = Object.entries(data?.baselines ?? {});
  const colonnesAcceptation: DataTableColumn<[string, LigneAcceptation]>[] = [
    { id: 'usage', header: t('usage'), cell: ([key]) => libelle(key) },
    { id: 'acceptance', header: t('acceptance'), align: 'end', cell: ([, rate]) => <span className="tabular-nums">{rate.rate === null ? '—' : `${Math.round(rate.rate * 100)} %`}</span> },
    { id: 'decided', header: t('decided'), align: 'end', cell: ([, rate]) => <span className="tabular-nums">{rate.decided}</span> },
  ];
  const colonnesReferences: DataTableColumn<[string, AiEvalBaseline]>[] = [
    { id: 'usage', header: t('usage'), cell: ([key]) => libelle(key) },
    { id: 'global', header: t('baselineGlobal'), align: 'end', cell: ([, baseline]) => <span className="tabular-nums">{nombre(baseline.global)}</span> },
    { id: 'model', header: t('baselineModel'), cell: ([, baseline]) => baseline.model ?? '—' },
    {
      id: 'date',
      header: t('baselineDate'),
      cell: ([, baseline]) => (baseline.updated_at ? format.dateTime(new Date(baseline.updated_at), { dateStyle: 'medium' }) : '—'),
    },
  ];

  return (
    <div className="space-y-4 max-md:pt-5" data-testid="onglet-couts">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={choix} onValueChange={(v) => v !== null && setChoix(v as Periode)} items={optionsPeriode}>
          <SelectTrigger aria-label={tIa('periode')} className="w-full bg-card md:w-auto" data-testid="periode-des-couts">
            <span className="font-normal text-muted-foreground">{tIa('periodeLibelle')}</span>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {optionsPeriode.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {choix === 'dates' ? (
          <>
            <DatePicker id="ai-from" aria-label={t('from')} placeholder={t('from')} value={dates.du} max={dates.au} onValueChange={(v) => v && setDates((p) => ({ ...p, du: v }))} />
            <DatePicker id="ai-to" aria-label={t('to')} placeholder={t('to')} value={dates.au} min={dates.du} onValueChange={(v) => v && setDates((p) => ({ ...p, au: v }))} />
          </>
        ) : null}
        {taux ? <span className="ml-auto text-[0.8125rem] text-muted-foreground">{tIa('taux', { taux })}</span> : null}
      </div>
      <EtatDeLecture chargement={query.isPending && lecteur} erreur={query.error} donnee={query.data} onRetry={() => void query.refetch()} quoi="liste" panne="ia">
        {refusFournisseur > 0 ? <p role="status" className="text-sm font-medium">{t('providerRejectionsNotice', { count: refusFournisseur })}</p> : null}
        {sansTarif ? <p role="status" className="text-sm font-medium">{tConsole('sansTarif')}</p> : null}
        {jours.length === 0 ? (
          <EmptyState icon={<BarChart3 className="size-8" aria-hidden="true" />} title={t('emptyTitle')} description={t('emptyDescription')} />
        ) : (
          <div className="space-y-4">
            <DataTable
              caption={tIa('legende')}
              columns={colonnesDesJours}
              rows={jours}
              rowKey={(j) => j.date}
              rowProps={(j) => (j.date === aujourdhui ? { className: 'bg-primary/[0.06] [&>td:first-child]:shadow-[inset_2px_0_0_var(--primary)]' } : {})}
              pied={piedDesJours}
            />
            <DataTable caption={t('caption')} columns={columns} rows={data?.days ?? []} rowKey={(row) => `${row.date}-${row.usage_key}`} density="compact" />
          </div>
        )}
        {data?.evaluations && data.evaluations.calls > 0 ? (
          <p className="text-[0.8125rem] text-muted-foreground" title={formaterMontantIa(data.evaluations.cost_usd)}>
            {tIa('evaluations', { montant: libelleMontantIa(data.evaluations.cost_usd, taux) })}
          </p>
        ) : null}
        {acceptance.length > 0 ? (
          <DataTable caption={t('acceptanceCaption')} columns={colonnesAcceptation} rows={acceptance} rowKey={([key]) => key} density="compact" />
        ) : null}
        {baselines.length > 0 ? (
          <DataTable caption={t('baselinesCaption')} columns={colonnesReferences} rows={baselines} rowKey={([key]) => key} density="compact" />
        ) : null}
      </EtatDeLecture>
    </div>
  );
}
