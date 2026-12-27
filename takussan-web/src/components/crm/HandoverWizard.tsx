'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import { usePerimer } from '@/hooks/useEcriture';
import { ApiError } from '@/lib/api';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { nomAffichable } from '@/lib/identite';
import { ResteDuPartant, resteOuvert, type ChoixDuReste } from '@/components/crm/ResteDuPartant';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import {
  AGENT_CRM_QUERY_KEY,
  fetchAgencyAgents,
  fetchMemberPortfolio,
  handOverPortfolio,
  removeMember,
  type HandoverResult,
} from '@/lib/queries/agent-crm';
import type { MemberPortfolio, PortfolioCategory } from '@/types/agent-crm';

/** Valeur repère de « aucun successeur » : une valeur vide n'est pas une option du Select. */
const AUCUN_SUCCESSEUR = '__none__';

interface Leaver {
  readonly id: number;
  readonly first_name: string;
  readonly last_name: string;
  readonly email?: string | null;
  readonly phone?: string | null;
}

interface HandoverWizardProps {
  readonly agencyId: number;
  readonly member: Leaver | null;
  readonly onClose: () => void;
  readonly onDone: () => void;
}

// L'ordre de `AgentPortfolio::TRANSFERABLE` (API) : les biens avant les collaborations, que la
// passation traite dans cet ordre (TCK-603, ADR-0059 §3).
const CATEGORIES: readonly PortfolioCategory[] = [
  'tasks', 'visits', 'maintenance', 'responsible_properties', 'held_properties', 'collaborations', 'customers',
  'contact_leads', 'owner_referents',
];

/**
 * TCK-591 §8 — « Retirer de l'agence » ouvre la PASSATION, pas une simple confirmation : on voit
 * ce que le partant porte (tâches, visites, interventions, collaborations, clients, biens), on
 * choisit un repreneur, on relit, puis l'API transmet ET retire dans la même transaction.
 *
 * Sans repreneur, le retrait reste possible, mais ASSUMÉ (`leave_unassigned`) : c'est le refus
 * `agency_member.portfolio_not_empty` de l'API rendu en choix explicite. Ce que l'API ne transmet pas encore
 * (`pending`) est dit, et exige ce même aveu.
 *
 * TCK-603 — les biens se transmettent : ceux dont le partant est l'agent responsable (la marque passe
 * au repreneur, le bailleur reste propriétaire) et ceux saisis à son nom. `pending` est vide depuis ;
 * le mécanisme reste pour la prochaine catégorie que l'API comptera avant de savoir la transmettre.
 *
 * P275.06 — ce que le partant laisse d'ouvert (`ResteDuPartant`) se décide à côté, sans jamais bloquer le retrait.
 *
 * TCK-616 AC6 — quand la passation touche des baux (brouillons passés au repreneur, baux engagés
 * restés au nom du partant), le bilan s'affiche avant de fermer : le compte des brouillons, et un
 * lien vers chaque bail à reprendre à la main. Sans bail touché, la fenêtre se ferme comme avant.
 */
export function HandoverWizard({ agencyId, member, onClose, onDone }: HandoverWizardProps) {
  const t = useTranslations('agentCrm.handover');
  const { token } = useAuth();
  // TCK-1203 — passation et retrait exigent la 2FA de l'agence (`AgentHandoverController`, `removeAgent`).
  const garde = useGardeDoubleFacteur();
  const [successor, setSuccessor] = useState('');
  const [leaveUnassigned, setLeaveUnassigned] = useState(false);
  const [reste, setReste] = useState<ChoixDuReste>({});
  const [step, setStep] = useState<'choose' | 'review' | 'done'>('choose');
  const [leases, setLeases] = useState<HandoverResult['leases'] | null>(null);

  const open = member !== null;
  const memberId = member?.id ?? 0;
  const name = member ? nomAffichable(member) : '';

  const portfolio = useQuery<MemberPortfolio, ApiError>({
    queryKey: AGENT_CRM_QUERY_KEY.portfolio(agencyId, memberId),
    queryFn: () => fetchMemberPortfolio(token ?? '', agencyId, memberId),
    enabled: open && !!token,
    retry: false,
  });
  const agents = useQuery({
    queryKey: AGENT_CRM_QUERY_KEY.staff(agencyId),
    queryFn: () => fetchAgencyAgents(token ?? '', agencyId),
    enabled: open && !!token,
    retry: false,
  });

  const finish = () => {
    setSuccessor('');
    setLeaveUnassigned(false);
    setReste({});
    setStep('choose');
    setLeases(null);
    onDone();
  };

  const perimer = usePerimer();
  const transfer = useMutation<HandoverResult, ApiError, void>({
    mutationFn: () =>
      avecGardeDoubleFacteur(
        () =>
          handOverPortfolio(token ?? '', agencyId, memberId, {
            successor_id: Number(successor),
            remove_after: true,
            leave_unassigned: leaveUnassigned,
            ...reste,
          }),
        garde,
      ),
    onSuccess: (result) => {
      // Ses biens et ses clients ont changé de responsable.
      void perimer('bien');
      void perimer('client');
      const touched = result.leases;
      if (touched && (touched.moved > 0 || touched.to_review.length > 0)) {
        setLeases(touched);
        setStep('done');
        return;
      }
      finish();
    },
  });
  const removeOnly = useMutation<void, ApiError, void>({
    mutationFn: () =>
      avecGardeDoubleFacteur(() => removeMember(token ?? '', agencyId, memberId, { leave_unassigned: leaveUnassigned, ...reste }), garde),
    onSuccess: finish,
  });

  const counts = portfolio.data?.portfolio;
  const traces = portfolio.data?.traces;
  const aUnReste = resteOuvert(traces);
  const pending = new Set(portfolio.data?.pending ?? []);
  const lines = CATEGORIES.filter((c) => (counts?.[c] ?? 0) > 0);
  const empty = counts !== undefined && lines.length === 0;
  const pendingCount = lines.filter((c) => pending.has(c)).reduce((n, c) => n + (counts?.[c] ?? 0), 0);
  const candidates = (agents.data ?? []).filter((a) => a.id !== memberId);
  const successorName = candidates.find((a) => String(a.id) === successor)?.name ?? '';
  const busy = transfer.isPending || removeOnly.isPending;
  const failure = transfer.error ?? removeOnly.error;
  // Un retrait sans repreneur, ou avec des biens que l'API ne transmet pas encore, exige l'aveu.
  const needsLeave = !empty && (successor === '' || pendingCount > 0);

  const close = () => {
    if (busy) return;
    // La passation a eu lieu : fermer le bilan, c'est la terminer.
    if (step === 'done') {
      finish();
      return;
    }
    setSuccessor('');
    setLeaveUnassigned(false);
    setReste({});
    setStep('choose');
    onClose();
  };

  const optionsSuccesseur = [
    { value: AUCUN_SUCCESSEUR, label: t('noSuccessor') },
    ...candidates.map((a) => ({ value: String(a.id), label: a.name })),
  ];

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? close() : undefined)}>
      <DialogContent data-testid="handover-wizard">
        <DialogHeader>
          <DialogTitle>{t('title', { name })}</DialogTitle>
          <DialogDescription>{empty ? t(aUnReste ? 'emptyPortfolioTraces' : 'emptyPortfolio') : t('intro', { name })}</DialogDescription>
        </DialogHeader>

        {portfolio.isPending ? (
          <div className="flex justify-center py-6 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" aria-hidden="true" />
          </div>
        ) : portfolio.isError ? (
          <p role="alert" className="text-sm text-destructive">{portfolio.error.proseServeur ?? t('loadFailed')}</p>
        ) : empty ? null : step === 'choose' ? (
          <div className="space-y-4 text-sm">
            <ul className="space-y-1" data-testid="handover-portfolio">
              {lines.map((c) => (
                <li key={c} className="flex justify-between gap-3">
                  <span>{t(`category.${c}`)}</span>
                  <span className="tabular-nums font-medium">
                    {counts?.[c]}
                    {pending.has(c) ? ` · ${t('notTransferable')}` : ''}
                  </span>
                </li>
              ))}
            </ul>
            <div className="space-y-1">
              <label htmlFor="handover-successor" className="font-medium">{t('successor')}</label>
              <Select
                value={successor === '' ? AUCUN_SUCCESSEUR : successor}
                onValueChange={(next) => {
                  if (next === null) return;
                  setSuccessor(next === AUCUN_SUCCESSEUR ? '' : next);
                }}
                items={optionsSuccesseur}
              >
                <SelectTrigger id="handover-successor" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {optionsSuccesseur.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {needsLeave ? (
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-0.5 size-5 accent-primary"
                  checked={leaveUnassigned}
                  onChange={(e) => setLeaveUnassigned(e.target.checked)}
                />
                <span>{successor === '' ? t('leaveAll') : t('leavePending', { count: pendingCount })}</span>
              </label>
            ) : null}
          </div>
        ) : step === 'done' && leases ? (
          <div className="space-y-2 text-sm" data-testid="handover-leases">
            <p className="font-medium">{t('leases.title')}</p>
            {leases.moved > 0 ? <p>{t('leases.moved', { count: leases.moved, successor: successorName })}</p> : null}
            {leases.to_review.length > 0 ? (
              <>
                <p>{t('leases.toReview', { count: leases.to_review.length, name })}</p>
                <ul className="list-disc space-y-0.5 pl-5">
                  {leases.to_review.map((id) => (
                    <li key={id}>
                      <Link href={`/app/leases/${id}`} className="font-semibold text-foreground underline-offset-2 hover:underline">
                        {t('leases.link', { id })}
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
        ) : (
          <div className="space-y-2 text-sm" data-testid="handover-review">
            <p>{t('reviewIntro', { successor: successorName, name })}</p>
            <ul className="list-disc space-y-0.5 pl-5">
              {lines.filter((c) => !pending.has(c)).map((c) => (
                <li key={c}>{t('reviewLine', { count: counts?.[c] ?? 0, category: t(`category.${c}`) })}</li>
              ))}
            </ul>
            {pendingCount > 0 ? <p className="text-muted-foreground">{t('reviewPending', { count: pendingCount })}</p> : null}
          </div>
        )}

        {traces && aUnReste && step !== 'done' ? (
          <ResteDuPartant traces={traces} name={name} choix={reste} onChange={setReste} disabled={busy} />
        ) : null}

        {failure ? <p role="alert" className="text-sm text-destructive">{failure.proseServeur ?? t('failed')}</p> : null}

        <DialogFooter>
          {step === 'done' ? (
            <Button data-testid="handover-leases-close" onClick={finish}>{t('leases.close')}</Button>
          ) : (
          <>
          <Button variant="outline" onClick={step === 'review' ? () => setStep('choose') : close} disabled={busy}>
            {step === 'review' ? t('back') : t('cancel')}
          </Button>
          {empty || (step === 'choose' && successor === '') ? (
            <Button
              variant="destructive"
              disabled={busy || portfolio.isPending || portfolio.isError || (needsLeave && !leaveUnassigned)}
              onClick={() => removeOnly.mutate()}
            >
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              {t('removeOnly')}
            </Button>
          ) : step === 'choose' ? (
            <Button disabled={needsLeave && !leaveUnassigned} onClick={() => setStep('review')}>
              {t('next')}
            </Button>
          ) : (
            <Button variant="destructive" disabled={busy} onClick={() => transfer.mutate()}>
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              {t('confirm')}
            </Button>
          )}
          </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
