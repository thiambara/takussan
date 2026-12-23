'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { FlaskConical } from 'lucide-react';
import { Geste, usePeutAgir } from '@/components/admin/super/briques/Geste';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { StatusBadge, type StatusTone } from '@/components/console/StatusBadge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { fetchAdminAiEvaluationSuite, postAdminAiEvaluationSuite } from '@/lib/queries/super-admin';
import type { AiEvalReport, AiEvaluationStatus } from '@/types/super-admin';
import { MontantIa, libelleMontantIa, useLibelleDUsage } from './pieces';

const CLE = ['super-admin', 'ai', 'evaluation-suite'] as const;

const TON_PAR_STATUT: Record<AiEvaluationStatus, StatusTone> = {
  queued: 'neutral',
  running: 'info',
  done: 'success',
  failed: 'danger',
};

const TON_DU_VERDICT: Record<'tenue' | 'sous', StatusTone> = { tenue: 'success', sous: 'danger' };

type Ligne = [string, AiEvalReport | null];

/** La dernière évaluation complète, relue toutes les 3 s tant qu'elle tourne. Lue sous `platform.ai.view`. */
function useEvaluationComplete() {
  const lecteur = usePeutAgir('platform.ai.view');
  const query = useQuery({
    queryKey: CLE,
    queryFn: fetchAdminAiEvaluationSuite,
    enabled: lecteur,
    refetchInterval: (q) => (q.state.data?.data && ['queued', 'running'].includes(q.state.data.data.status) ? 3000 : false),
  });
  const run = query.data?.data ?? null;
  const enCours = run !== null && ['queued', 'running'].includes(run.status);
  // P274.02 — un passage échoué garde le rapport des usages joués : il s'affiche sous le message d'échec.
  const fini = run?.status === 'done' || run?.status === 'failed';
  const rapports = fini && run.report ? Object.entries(run.report.usages) : [];
  const nonEvalues = fini ? (run.report?.not_evaluated ?? []) : [];
  return { query, run, enCours, rapports, nonEvalues };
}

/**
 * TCK-2459 — l'évaluation complète ne tourne plus la nuit : elle se lance à la main, parce qu'elle appelle de vrais
 * modèles. Le coût du dernier passage s'affiche AVANT de confirmer, pas après.
 *
 * TCK-3078 — rangée dans l'onglet Rôles (plus dans Coûts) : un bouton SECONDAIRE en tête de l'onglet, sous le geste
 * `platform.ai.manage`, toujours confirmé ; le rapport s'affiche sous la table des rôles (`DerniereEvaluationComplete`).
 */
export function LancerLEvaluationComplete() {
  const t = useTranslations('superAdmin.pages.ai.suite');
  const tIa = useTranslations('superAdmin.ia.evaluation');
  const tCommon = useTranslations('common');
  const messageErreur = useMessageErreurApi();
  const garde = useGardeDoubleFacteur();
  const queryClient = useQueryClient();
  const [confirmer, setConfirmer] = useState(false);
  const { query, run, enCours, rapports } = useEvaluationComplete();

  const lancer = useMutation({
    mutationFn: () => avecGardeDoubleFacteur(() => postAdminAiEvaluationSuite(), garde),
    onSuccess: (reponse) => {
      queryClient.setQueryData(CLE, reponse);
      setConfirmer(false);
    },
  });

  return (
    <Geste geste="platform.ai.manage">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={enCours || query.isLoading}
        onClick={() => { lancer.reset(); setConfirmer(true); }}
        data-testid="ai-suite-lancer"
      >
        <FlaskConical className="size-3.5" aria-hidden="true" />
        {enCours ? t('running') : tIa('lancer')}
      </Button>
      <Dialog open={confirmer} onOpenChange={setConfirmer}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('confirmTitle')}</DialogTitle>
            <DialogDescription>
              {t('description')}{' '}
              {run?.status === 'done' && rapports.length > 0
                ? t('confirmWithCost', { cost: libelleMontantIa(run?.total_cost_usd ?? '0', run?.usd_to_xof) })
                : t('confirmNoCost')}
            </DialogDescription>
          </DialogHeader>
          {lancer.isError ? <p role="alert" className="text-sm text-destructive">{messageErreur(lancer.error)}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmer(false)}>{tCommon('actions.cancel')}</Button>
            <Button type="button" disabled={lancer.isPending} onClick={() => lancer.mutate()} data-testid="ai-suite-confirmer">{t('confirm')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Geste>
  );
}

/** Le dernier passage de l'évaluation complète : état, date, coût, et le rapport par usage. */
export function DerniereEvaluationComplete() {
  const t = useTranslations('superAdmin.pages.ai.suite');
  const tIa = useTranslations('superAdmin.ia.evaluation');
  const format = useFormatter();
  const fmt = useFormatteurs();
  const messageErreur = useMessageErreurApi();
  const libelle = useLibelleDUsage();
  const { query, run, rapports, nonEvalues } = useEvaluationComplete();

  const nombre = (valeur: number) => fmt.nombre(valeur, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // P274.01 — un usage non évalué (coupé, ou en erreur) a sa ligne, sans score ni verdict de la référence.
  const lignes: Ligne[] = [...rapports, ...nonEvalues.map((u): Ligne => [u.usage, null])];
  const colonnes: DataTableColumn<Ligne>[] = [
    { id: 'usage', header: t('columns.usage'), cell: ([key]) => libelle(key) },
    { id: 'score', header: t('columns.score'), align: 'end', cell: ([, r]) => <span className="tabular-nums">{r ? nombre(r.global) : '—'}</span> },
    { id: 'baseline', header: t('columns.baseline'), align: 'end', cell: ([, r]) => <span className="tabular-nums">{r?.baseline ? nombre(r.baseline.global) : '—'}</span> },
    { id: 'cases', header: t('columns.cases'), align: 'end', cell: ([, r]) => <span className="tabular-nums">{r?.cases ?? '—'}</span> },
    { id: 'failures', header: t('columns.failures'), align: 'end', cell: ([, r]) => <span className="tabular-nums">{r?.failures ?? '—'}</span> },
    { id: 'cost', header: t('columns.cost'), align: 'end', cell: ([key, r]) => <MontantIa usd={r?.cost_usd ?? nonEvalues.find((u) => u.usage === key)?.cost_usd ?? '0'} taux={run?.usd_to_xof} /> },
    {
      id: 'verdict',
      header: t('columns.verdict'),
      cell: ([, r]) => r
        ? <StatusBadge tone={TON_DU_VERDICT[r.below_baseline ? 'sous' : 'tenue']} label={r.below_baseline ? t('verdictBelow') : t('verdictOk')} />
        : <StatusBadge tone="neutral" label={t('verdictNotEvaluated')} />,
    },
  ];

  if (query.isLoading) return null;
  if (query.isError) return <p role="status" className="text-detail text-muted-foreground">{tIa('lectureImpossible', { detail: messageErreur(query.error) })}</p>;
  if (run === null) return <p className="text-detail text-muted-foreground">{t('never')}</p>;

  const enEchec = run.status === 'failed';
  return (
    <section aria-label={t('title')} className="space-y-3" data-testid="derniere-evaluation-complete">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-detail text-muted-foreground" aria-live="polite">
        <span>{tIa('derniere')}</span>
        <StatusBadge tone={TON_PAR_STATUT[run.status]} label={t(`status.${run.status}`)} />
        {run.created_at ? <span>{t('startedAt', { date: format.dateTime(new Date(run.created_at), { dateStyle: 'medium', timeStyle: 'short' }) })}</span> : null}
        {lignes.length > 0 ? <span className="tabular-nums">{t('total', { cost: libelleMontantIa(run.total_cost_usd ?? '0', run.usd_to_xof) })}</span> : null}
        {enEchec ? <span role="alert" className="text-destructive">{t('failed')}</span> : null}
      </div>
      {lignes.length > 0 ? (
        <DataTable caption={t('caption')} columns={colonnes} rows={lignes} rowKey={([key]) => key} density="compact" />
      ) : null}
    </section>
  );
}
