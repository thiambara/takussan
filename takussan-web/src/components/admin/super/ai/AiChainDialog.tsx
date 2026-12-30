'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { usePeutAgir } from '@/components/admin/super/briques/Geste';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { StatusBadge, type StatusTone } from '@/components/console/StatusBadge';
import { EchecDeLecture } from '@/components/feedback/EchecDeLecture';
import { VersionChangeeAilleurs } from '@/components/forms/VersionChangeeAilleurs';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { fetchAdminAiEvaluation, fetchAdminAiEvaluationLatest, postAdminAiEvaluation, putAdminAiRole } from '@/lib/queries/super-admin';
import type { AiEvaluationStatus, AiModelLink, AiProvider, AiRoleRow } from '@/types/super-admin';
import { lireNombre } from '@/lib/clavier';
import { memeValeurLue } from '@/lib/saisie-relue';
import { cn } from '@/lib/utils';
import { ERREURS_APPEL_IA, exigeUnMotif } from './codes-erreur-appel';
import { modelesPourLeRole } from './natures';
import { libelleMontantIa, useLibelleDUsage } from './pieces';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** La ligne VIVANTE : relue pendant que le dialogue est ouvert, il le dit (TCK-3635). */
  row: AiRoleRow;
  providers: AiProvider[];
};

const TON_PAR_STATUT: Record<AiEvaluationStatus, StatusTone> = {
  queued: 'neutral',
  running: 'info',
  done: 'success',
  failed: 'danger',
};

/** Les codes pointés qu'écrit l'API dans `error_code` (`AiEvaluationRun`, `RunAiEvaluation::failed`). */
const ERREURS_CONNUES = { 'ai.eval.job_lost': 'jobLost', 'ai.eval.job_failed': 'jobFailed' } as const;

/** P274.03 — sous ce délai, une réponse ordinaire risque d'être coupée : on avertit, sans rien interdire. */
const DELAI_COURT_SECONDES = 10;

const memeModele = (a: AiModelLink | undefined, b: AiModelLink | undefined) => a?.provider === b?.provider && a?.model === b?.model;

/**
 * TCK-2385 — la chaîne d'un rôle se réordonne ici, et changer de modèle n'est jamais un simple menu :
 * le premier maillon s'évalue (« en place / candidat »), et le bouton d'application suit le verdict.
 */
export function AiChainDialog({ open, onOpenChange, row, providers }: Props) {
  const t = useTranslations('superAdmin.pages.ai.chain');
  const tAi = useTranslations('superAdmin.pages.ai');
  const tRoles = useTranslations('superAdmin.pages.ai.roles');
  const tIaRoles = useTranslations('superAdmin.ia.roles');
  const fmt = useFormatteurs();
  const format = useFormatter();
  const tSuite = useTranslations('superAdmin.pages.ai.suite');
  const libelleDUsage = useLibelleDUsage();
  const messageErreur = useMessageErreurApi();
  const garde = useGardeDoubleFacteur();
  const queryClient = useQueryClient();
  // TCK-3078 — évaluer et appliquer sont des écritures (`platform.ai.manage`) : sans le geste, ni l'un ni l'autre.
  const peutRegler = usePeutAgir('platform.ai.manage');
  const [chain, setChain] = useState<AiModelLink[]>(row.chain);
  // TCK-3635 (P303.10) — la version d'où part ce dialogue ; la chaîne s'envoie entière, elle remplacerait une plus neuve.
  const [depart, setDepart] = useState<AiModelLink[]>(row.chain);
  const [runId, setRunId] = useState<number | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  // Posé par un 422 `ai.evaluation_below_baseline` : l'API connaît une évaluation sous la référence
  // que cet écran n'a pas relancée ; le motif devient exigible sans qu'une nouvelle évaluation le dise.
  const [motifExige, setMotifExige] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const estJoignable = (link: AiModelLink) => providers.some((p) => p.key === link.provider && p.selectable);
  // Un maillon dont le fournisseur n'est pas prêt ne part pas : il ne prend pas sa part du temps des autres. La
  // transcription, elle, partage entre tous les maillons de sa chaîne (`AiGateway::transcribe`).
  const maillonsJoues = row.role === 'transcription' ? chain.length : chain.filter(estJoignable).length;
  const delai = row.link_timeouts_seconds?.[Math.max(1, maillonsJoues) - 1];
  // P274.08 — seuls les modèles de la nature du rôle se proposent.
  const modelesDe = (cle: string) => modelesPourLeRole(providers.find((p) => p.key === cle), row.role);
  const premierSelectionnable = providers.find((p) => p.selectable && modelesDe(p.key).length > 0);

  const evaluation = useQuery({
    queryKey: ['super-admin', 'ai', 'evaluation', runId],
    queryFn: () => fetchAdminAiEvaluation(runId!),
    enabled: runId !== null,
    refetchInterval: (q) => (q.state.data && ['queued', 'running'].includes(q.state.data.data.status) ? 2000 : false),
  });
  // P274.05 — sans évaluation lancée ici, celle que l'API garde pour ce candidat : fermer le dialogue ne la perd pas, et
  // le refus d'affectation (`latestFor`) la lit. Toujours relue à l'ouverture : elle a pu finir entre-temps.
  const premier = chain[0];
  const gardee = useQuery({
    queryKey: ['super-admin', 'ai', 'evaluation', 'latest', row.role, premier?.provider, premier?.model],
    queryFn: () => fetchAdminAiEvaluationLatest(row.role, premier.provider, premier.model),
    enabled: runId === null && Boolean(premier?.provider && premier.model),
    staleTime: 0,
    refetchInterval: (q) => (q.state.data?.data && ['queued', 'running'].includes(q.state.data.data.status) ? 2000 : false),
  });
  // Une évaluation qui n'est plus celle du premier maillon (le maillon a changé pendant qu'elle
  // tournait, ou sa réponse est arrivée après coup) ne dit rien du candidat affiché : on l'ignore.
  const brute = runId !== null ? evaluation.data?.data : gardee.data?.data;
  const run = brute && brute.candidate?.provider === chain[0]?.provider && brute.candidate?.model === chain[0]?.model ? brute : undefined;
  const enCours = run !== undefined && ['queued', 'running'].includes(run.status);
  const nombre = (valeur: number) => fmt.nombre(valeur, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const reports = run?.status === 'done' && run.report ? Object.values(run.report.usages) : [];
  // P274.01 — un usage coupé (ou refusé) n'a pas de score : il se nomme, il ne condamne pas le candidat.
  const nonEvalues = run?.status === 'done' ? (run.report?.not_evaluated ?? []) : [];
  const nommer = (coupes: boolean) => nonEvalues.filter((u) => (u.error_code === 'ai.evaluation_usage_disabled') === coupes).map((u) => libelleDUsage(u.usage)).join(', ');
  const below = run?.status === 'done' && run.below_baseline === true;
  // Une évaluation relue n'exige rien d'un premier maillon déjà en place : l'API ne le rejuge pas.
  const dejaEnPlace = memeModele(chain[0], row.chain[0]);
  const motifRequis = motifExige || (below && (runId !== null || !dejaEnPlace));

  const evaluate = useMutation({
    mutationFn: () => avecGardeDoubleFacteur(() => postAdminAiEvaluation({ role: row.role, ...chain[0], chain_length: Math.max(1, maillonsJoues) }), garde),
    onSuccess: (response) => {
      setError(null);
      setRunId(response.data.id);
      void queryClient.invalidateQueries({ queryKey: ['super-admin', 'ai', 'evaluation', 'latest', row.role] });
    },
    onError: (e) => setError(messageErreur(e)),
  });
  const save = useMutation({
    mutationFn: () => avecGardeDoubleFacteur(
      () => putAdminAiRole(row.role, chain, motifRequis ? overrideReason.trim() || undefined : undefined),
      garde,
    ),
    onSuccess: (data) => {
      queryClient.setQueryData(['super-admin', 'ai', 'roles'], data);
      // La chaîne d'un usage dérive de celle de son rôle : la lecture des usages est périmée.
      void queryClient.invalidateQueries({ queryKey: ['super-admin', 'ai', 'usages'] });
      onOpenChange(false);
    },
    onError: (e) => {
      if (exigeUnMotif(e)) setMotifExige(true);
      setError(messageErreur(e));
    },
  });
  const canSave = chain.length > 0 && !save.isPending && (!motifRequis || overrideReason.trim() !== '');

  // Un premier maillon d'un autre modèle rend l'évaluation (et le refus qu'elle a pu valoir) caduque ; toucher aux secours,
  // non (P274.05). Le plafond de jetons n'y change rien : le refus d'affectation ne le lit pas.
  const changer = (next: AiModelLink[]) => {
    setError(null);
    setChain(next);
    if (!memeModele(chain[0], next[0])) {
      setRunId(null);
      setMotifExige(false);
    }
  };
  const update = (index: number, patch: Partial<AiModelLink>) => {
    changer(chain.map((link, i) => (i === index ? { ...link, ...patch } : link)));
  };
  const move = (index: number, delta: number) => {
    const next = [...chain];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    changer(next);
  };

  const libelleVerdict = !below
    ? t('verdictOk')
    : reports.some((report) => report.verdict === 'ai.eval.failures')
      ? t('verdictFailures')
      : reports.some((report) => report.verdict === 'ai.eval.baseline_stale')
        ? t('verdictBaselineStale')
        : t('verdictBelow');
  // Aucune référence nulle part : il n'y a rien à tenir, « tient la référence » serait faux.
  const sansReference = !below && reports.length > 0 && reports.every((report) => report.baseline === null);
  const erreurConnue = run?.error_code ? ERREURS_CONNUES[run.error_code as keyof typeof ERREURS_CONNUES] : undefined;
  const erreurAppel = run?.error_code ? ERREURS_APPEL_IA[run.error_code] : undefined;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl grid-cols-[minmax(0,1fr)]">
        <DialogHeader>
          <DialogTitle>{t('title', { role: tRoles(`names.${row.role}`) })}</DialogTitle>
        </DialogHeader>

        {/* P274.10 — la représentation sémantique ne bascule pas : deux modèles ne rendent pas des vecteurs comparables. */}
        {row.role === 'embedding' ? <p className="text-sm text-muted-foreground">{tIaRoles('premierSeul')}</p> : null}
        <ol className="space-y-3">
          {chain.map((link, index) => {
            // Le modèle déjà en chaîne reste lisible, même d'une autre nature : un réglage en place n'est pas coupé.
            const models = (providers.find((p) => p.key === link.provider)?.models ?? []).filter((m) => m === link.model || modelesDe(link.provider).includes(m));
            // TCK-2450 — le fournisseur déjà en chaîne reste lisible, même devenu non sélectionnable : l'API refusera de l'enregistrer.
            const proposes = providers.filter((p) => (p.selectable && modelesDe(p.key).length > 0) || p.key === link.provider);
            return (
              <li key={index} className="rounded-xl border border-border bg-card p-3">
                <p className="mb-2 text-sm font-medium">{t('link', { position: index + 1 })}</p>
                <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-3">
                  <div className="min-w-0 space-y-1">
                    <Label id={`provider-${index}`}>{t('provider')}</Label>
                    <Select
                      value={link.provider}
                      onValueChange={(v) => v && update(index, { provider: v, model: modelesDe(v)[0] ?? '' })}
                      items={proposes.map((p) => ({ value: p.key, label: p.legal_name }))}
                    >
                      <SelectTrigger id={`fournisseur-du-maillon-${index}`} className="w-full" aria-labelledby={`provider-${index}`}><SelectValue /></SelectTrigger>
                      <SelectContent>{proposes.map((p) => <SelectItem key={p.key} value={p.key}>{p.legal_name}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <Label id={`model-${index}`}>{t('model')}</Label>
                    <Select value={link.model} onValueChange={(v) => v && update(index, { model: v })} items={models.map((m) => ({ value: m, label: m }))}>
                      <SelectTrigger className="w-full min-w-0" aria-labelledby={`model-${index}`}><SelectValue /></SelectTrigger>
                      <SelectContent>{models.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`max-${index}`}>{t('maxTokens')}</Label>
                    <Input
                      profil="entier"
                      id={`max-${index}`}
                      min={1}
                      placeholder={t('maxTokensPlaceholder')}
                      value={link.max_tokens ?? ''}
                      onChange={(e) => {
                        const saisie = lireNombre(e.target.value);
                        update(index, { max_tokens: typeof saisie === 'number' ? saisie : null });
                      }}
                    />
                  </div>
                </div>
                {delai !== undefined && estJoignable(link) ? (
                  <p className={cn('mt-2 text-xs', delai < DELAI_COURT_SECONDES ? 'text-warning' : 'text-muted-foreground')}>
                    {delai < DELAI_COURT_SECONDES ? t('linkTimeoutShort', { secondes: delai }) : t('linkTimeout', { secondes: delai })}
                  </p>
                ) : null}
                <div className="mt-2 flex gap-1">
                  <Button size="sm" variant="ghost" disabled={index === 0} onClick={() => move(index, -1)} aria-label={t('up', { position: index + 1 })}><ArrowUp className="size-4" aria-hidden="true" /></Button>
                  <Button size="sm" variant="ghost" disabled={index === chain.length - 1} onClick={() => move(index, 1)} aria-label={t('down', { position: index + 1 })}><ArrowDown className="size-4" aria-hidden="true" /></Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={chain.length === 1}
                    onClick={() => changer(chain.filter((_, i) => i !== index))}
                    aria-label={t('remove')}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ol>
        <Button
          variant="outline"
          size="sm"
          disabled={chain.length >= 5 || premierSelectionnable === undefined}
          onClick={() => {
            if (!premierSelectionnable) return;
            changer([...chain, { provider: premierSelectionnable.key, model: modelesDe(premierSelectionnable.key)[0] ?? '', max_tokens: null }]);
          }}
        >
          <Plus className="size-4" aria-hidden="true" /> {t('add')}
        </Button>

        <section className="space-y-2 rounded-xl border border-border p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium">{t('comparison')}</h3>
            {peutRegler ? (
              <Button size="sm" variant="outline" disabled={evaluate.isPending || enCours || chain.length === 0} onClick={() => evaluate.mutate()}>{t('evaluate')}</Button>
            ) : null}
          </div>
          {run ? <StatusBadge label={tAi(`evaluationStatus.${run.status}`)} tone={TON_PAR_STATUT[run.status]} /> : null}
          {run ? <p className="text-xs text-muted-foreground">{t('evaluatedCandidate', { model: `${run.candidate?.provider} · ${run.candidate?.model}` })}</p> : null}
          {run?.created_at ? <p className="text-xs text-muted-foreground">{tSuite('startedAt', { date: format.dateTime(new Date(run.created_at), { dateStyle: 'medium', timeStyle: 'short' }) })}</p> : null}
          {enCours ? <p className="text-sm text-muted-foreground" role="status">{t('evaluating')}</p> : null}
          {/* Relue en échec, l'évaluation gardée ne passe pas pour « jamais évalué » : l'écran le dit et la relance. */}
          {runId === null ? <EchecDeLecture lectures={[gardee]} /> : null}
          {evaluation.isError ? <p className="text-sm text-destructive" role="alert">{messageErreur(evaluation.error)}</p> : null}
          {run?.status === 'failed' ? (
            <div className="space-y-0.5 text-sm text-destructive">
              <p>{t('evaluationFailed')}</p>
              {erreurConnue ? <p>{t(`evaluationErrors.${erreurConnue}`)}</p> : null}
              {erreurAppel ? <p>{tAi(`callErrors.${erreurAppel}`)}</p> : null}
              {!erreurConnue && !erreurAppel && run.error_code ? <p className="text-xs text-muted-foreground">{t('evaluationErrorCode', { code: run.error_code })}</p> : null}
            </div>
          ) : null}
          {run?.status === 'done' && run.report ? (
            <>
              {sansReference ? (
                <StatusBadge label={t('noBaseline')} tone="neutral" />
              ) : (
                <StatusBadge label={libelleVerdict} tone={below ? 'danger' : 'success'} />
              )}
              {nommer(true) ? <p className="text-sm text-muted-foreground">{t('notEvaluatedCut', { usages: nommer(true) })}</p> : null}
              {nommer(false) ? <p className="text-sm text-muted-foreground">{t('notEvaluated', { usages: nommer(false) })}</p> : null}
              {reports.map((report) => (
                <table key={report.usage} className="w-full text-sm">
                  <caption className="text-left text-muted-foreground">
                    {report.usage}
                    {report.failures > 0 ? ` — ${t('failuresCount', { count: report.failures, cases: report.cases })}` : ''}
                  </caption>
                  <thead><tr><th scope="col" className="text-left">{t('field')}</th><th scope="col" className="text-right">{t('current')}</th><th scope="col" className="text-right">{t('candidate')}</th></tr></thead>
                  <tbody>
                    <tr className="font-medium">
                      <th scope="row" className="text-left font-medium">{t('global')}</th>
                      <td className="text-right tabular-nums">{report.baseline ? nombre(report.baseline.global) : '—'}</td>
                      <td className="text-right tabular-nums">{nombre(report.global)}</td>
                    </tr>
                    {Object.entries(report.fields).map(([field, score]) => (
                      <tr key={field}>
                        <td>{field}</td>
                        <td className="text-right tabular-nums">{report.baseline?.fields[field] !== undefined ? nombre(report.baseline.fields[field]) : '—'}</td>
                        <td className="text-right tabular-nums">{nombre(score)}</td>
                      </tr>
                    ))}
                    <tr className="text-muted-foreground">
                      <th scope="row" className="text-left font-normal">{t('evaluationCost')}</th>
                      <td className="text-right">—</td>
                      <td className="text-right tabular-nums">{libelleMontantIa(report.cost_usd, run?.usd_to_xof)}</td>
                    </tr>
                  </tbody>
                </table>
              ))}
            </>
          ) : null}
          {motifRequis ? (
            <div className="space-y-1">
              <Label htmlFor="override-reason">{t('overrideReason')}</Label>
              <Textarea profil="texte-long" placeholder={t('overrideReasonPlaceholder')} id="override-reason" value={overrideReason} maxLength={500} onChange={(e) => setOverrideReason(e.target.value)} />
              <p className="text-xs text-muted-foreground">{t('overrideHint')}</p>
            </div>
          ) : null}
        </section>

        {memeValeurLue(depart, row.chain) ? null : (
          <VersionChangeeAilleurs
            version={row.chain.map((m) => `${providers.find((p) => p.key === m.provider)?.legal_name ?? m.provider} · ${m.model}`).join(' → ')}
            champId="fournisseur-du-maillon-0"
            onRepartir={() => {
              setDepart(row.chain);
              changer(row.chain);
            }}
          />
        )}
        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('cancel')}</Button>
          {peutRegler ? <Button disabled={!canSave} onClick={() => save.mutate()}>{t('save')}</Button> : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
