'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Download } from 'lucide-react';

import { StatusBadge } from '@/components/console';
import { EchecDeLecture } from '@/components/feedback';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import { useTelechargementApi } from '@/hooks/useTelechargementApi';
import { cheminApi } from '@/lib/chemin-api';
import { formatCurrency, formatDate } from '@/lib/format';
import {
  useBeneficiaryPayoutMethods,
  usePayout,
  usePayoutApprove,
  usePayoutCancel,
  usePayoutMarkFailed,
  usePayoutMarkProcessed,
} from '@/lib/queries/payments';
import type { Locale } from '@/i18n/config';
import type { Payout, PayoutStatus } from '@/types/invoice';

import { GesteMotive } from './GesteMotive';
import { aUnAvis, DESTINATION_KINDS_BY_METHOD, PAYMENT_METHOD_VALUES, PAYOUT_STATUS_TONE } from './constants';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';

interface PayoutDetailDialogProps {
  readonly payoutId: number | null;
  readonly onClose: () => void;
  /** TCK-2651 — le bailleur lit SON versement : ni « Bailleur #8 » (c'est lui), ni `#id` en repli de référence. */
  readonly sansIdentifiants?: boolean;
}

/** Valeur repère de « aucune » : une valeur vide n'est pas une option du Select. */
const AUCUN = '__none__';

export function PayoutDetailDialog({ payoutId, onClose, sansIdentifiants = false }: PayoutDetailDialogProps) {
  const locale = useLocale() as Locale;
  const t = useTranslations('payments.payoutDetail');
  const tStatus = useTranslations('payments.payoutStatus');
  const tMethod = useTranslations('payments.methods');
  const tKind = useTranslations('payments.payoutMethodKinds');
  const messageErreur = useMessageErreurApi();
  const { data, isLoading, isError, error } = usePayout(payoutId);
  const router = useRouter();
  const approve = usePayoutApprove(payoutId ?? 0);
  const markProcessed = usePayoutMarkProcessed(payoutId ?? 0);
  const markFailed = usePayoutMarkFailed(payoutId ?? 0);
  const cancel = usePayoutCancel(payoutId ?? 0);
  // TCK-2916 — l'avis de versement (`GET /api/payouts/{id}/notice/pdf`, TCK-2909) d'un reversement au bailleur terminé.
  const avis = useTelechargementApi();

  const [paymentMethod, setPaymentMethod] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [cashNote, setCashNote] = useState('');
  const [destinationId, setDestinationId] = useState('');
  const [approveDestinationId, setApproveDestinationId] = useState<string | null>(null);
  const [failedReason, setFailedReason] = useState('');
  const [annulation, setAnnulation] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleAction = async (fn: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await fn();
      // P322.07 — la fiche du bailleur, gardée par Next, rendrait au retour l'ancien solde et les anciens chiffres du mois.
      router.refresh();
    } catch (e) {
      setActionError(messageErreur(e, t('actionFailed')));
    }
  };

  const payout = data?.data;
  const status = (payout?.status ?? 'pending') as PayoutStatus;
  const currency = payout?.currency || 'XOF';

  // TCK-3209 (ADR-0139) — les gestes sont ceux que l'API rend pour ce lecteur (`GestesDuReversement` :
  // capacités, état, bénéficiaire, quatre yeux) ; l'écran n'en recalcule aucun.
  const gestes = payout?.abilities;
  // TCK-594 (ADR-0039 §4) — les quatre yeux se DISENT plutôt que de se cacher : celui qui a préparé
  // voit pourquoi il n'approuve pas, celui qui a approuvé pourquoi il ne paie pas.
  const approbationRetenue = payout?.held_by_segregation === 'approve';
  const paiementRetenu = payout?.held_by_segregation === 'pay';
  // TCK-3451 (P293.02, P293.03) — personne d'autre ne peut approuver : le constat et ses sorties remplacent
  // « un autre membre doit l'approuver ».
  const sansApprobateur = payout?.no_approver_left === true;

  // TCK-3581 (P293.06) — l'API ne le dit qu'au personnel ; suspendu, retiré ou bloqué, l'écran ne le distingue pas.
  const nomDe = (acteur: NonNullable<Payout['issuer']>) =>
    acteur.no_longer_member ? t('noLongerMember', { name: acteur.name }) : acteur.name;

  // TCK-4008 (P346.02 ; ADR-0039, amendement du 2026-10-24, point 2.6) — à net nul, aucun argent ne part : ni moyen,
  // ni référence, ni destination ne se demandent, à l'approbation comme au paiement.
  const sansVersement = payout !== undefined && Number(payout.net_amount) === 0;
  const reprise = payout?.clawback_amount ?? 0;

  const method = sansVersement ? '' : paymentMethod || payout?.payment_method || '';
  const isCash = method === 'cash';

  // TCK-594 (ADR-0039 §6) — un paiement mobile money ou par virement part vers une destination
  // VÉRIFIÉE du bénéficiaire (sauf la caution rendue au locataire). Sans ce choix, un reversement
  // préparé sans destination — celui d'une facture d'intervention, toujours — ne se payait pas.
  const allowedKinds = DESTINATION_KINDS_BY_METHOD[method as keyof typeof DESTINATION_KINDS_BY_METHOD];
  const needsDestination = allowedKinds !== undefined && payout?.payee_role !== 'tenant';
  const mayPay = gestes?.pay === true || paiementRetenu;
  const mayApprove = gestes?.approve === true || approbationRetenue;
  // VERIF-594 N-1 — l'approbateur fixe (ou remplace) la destination en approuvant : approuvé sans
  // destination, un reversement ne se payait plus qu'en espèces ou par chèque. Il ne choisit
  // qu'une destination vérifiée pour l'agence, sous sa forme masquée.
  const approvesDestination = mayApprove && !sansVersement && payout?.payee_role !== 'tenant';
  const beneficiaryMethods = useBeneficiaryPayoutMethods(
    payout?.landlord_id,
    (mayPay && needsDestination) || approvesDestination,
  );
  // VERIF-594 M-4 — l'approbation couvre la destination : approuvé, le reversement ne part que vers
  // la destination approuvée (aucune, s'il a été approuvé sans). Le serveur refuse tout le reste.
  const approved = payout?.approved_by_id != null;
  const destinations = (beneficiaryMethods.data?.data ?? []).filter(
    (m) => m.verified && allowedKinds?.includes(m.kind) && (!approved || m.id === payout?.payout_method_id),
  );
  // P269.03 (TCK-3269) — tant que les destinations ne sont pas lues, l'écran n'en affirme rien et n'approuve pas :
  // l'approbation fige la destination, absente comprise.
  const destinationsLues = beneficiaryMethods.data !== undefined;
  const approbationEnAttente = approvesDestination && !destinationsLues;
  const plannedDestination = payout?.approved_destination_masked ?? payout?.payout_method_masked ?? null;
  const approvableDestinations = (beneficiaryMethods.data?.data ?? []).filter((m) => m.verified);
  // '' : garder la destination prévue (ou n'en fixer aucune). Sans destination prévue, la destination
  // par défaut vérifiée est proposée.
  const approveDestinationValue =
    approveDestinationId ??
    (payout?.payout_method_masked
      ? ''
      : String(approvableDestinations.find((m) => m.is_default)?.id ?? approvableDestinations[0]?.id ?? ''));
  const preselected =
    destinations.find((m) => m.id === payout?.payout_method_id) ?? destinations.find((m) => m.is_default) ?? destinations[0];
  const destination = destinations.find((m) => String(m.id) === destinationId) ?? preselected;
  const optionsApprobation = [
    {
      value: AUCUN,
      label: payout?.payout_method_masked
        ? t('approveKeepDestination', { masked: payout.payout_method_masked })
        : t('approveNoDestination'),
    },
    ...approvableDestinations.map((m) => ({
      value: String(m.id),
      label: t('approveDestinationOption', { kind: tKind(m.kind), masked: m.masked_identifier ?? '' }),
    })),
  ];
  const optionsMoyen = [
    { value: AUCUN, label: tMethod('none') },
    ...PAYMENT_METHOD_VALUES.map((value) => ({ value, label: tMethod(value) })),
  ];
  const optionsDestination = destinations.map((m) => ({
    value: String(m.id),
    label: `${tKind(m.kind)} · ${m.masked_identifier ?? ''}`,
  }));
  const canMarkProcessed =
    sansVersement ||
    (method !== '' &&
      (isCash ? transactionId.trim() !== '' || cashNote.trim() !== '' : transactionId.trim() !== '') &&
      (!needsDestination || destination !== undefined));

  return (
    <Dialog open={payoutId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {t('title', { reference: payout?.reference_number ?? (sansIdentifiants ? '—' : `#${payoutId}`) })}
          </DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="h-24 animate-pulse rounded-xl bg-card" />
        ) : isError ? (
          <p className="rounded-xl bg-card p-4 text-sm text-destructive">
            {messageErreur(error, t('notFound'))}
          </p>
        ) : payout ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <StatusBadge tone={PAYOUT_STATUS_TONE[status] ?? 'neutral'} label={tStatus(status)} />
              <span className="text-xs text-muted-foreground">
                {t('createdOn', {
                  date: payout.created_at ? formatDate(payout.created_at, locale) : '—',
                })}
              </span>
            </div>

            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              {sansIdentifiants ? null : (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t('landlord')}</dt>
                  <dd className="mt-0.5 text-foreground">#{payout.landlord_id}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t('period')}</dt>
                <dd className="mt-0.5 text-foreground">
                  {payout.period_start ? formatDate(payout.period_start, locale) : '—'}
                  {payout.period_end ? (
                    <>
                      {' → '}
                      {formatDate(payout.period_end, locale)}
                    </>
                  ) : null}
                </dd>
              </div>
              {payout.issuer ? (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t('preparedBy')}</dt>
                  <dd className="mt-0.5 text-foreground">{nomDe(payout.issuer)}</dd>
                </div>
              ) : null}
              {payout.approver ? (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t('approvedBy')}</dt>
                  <dd className="mt-0.5 text-foreground">{nomDe(payout.approver)}</dd>
                </div>
              ) : null}
              {payout.approved_at ? (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t('approvedOn')}</dt>
                  <dd className="mt-0.5 text-foreground">{formatDate(payout.approved_at, locale)}</dd>
                </div>
              ) : null}
              {(
                [
                  ['gross', payout.gross_amount],
                  ['commission', payout.commission_amount],
                  ['fees', payout.fees_amount ?? 0],
                  // P351 (ADR-0159) — ce qui explique le net : la reprise retenue, et ce que l'agence rend au bailleur.
                  ...(reprise > 0 ? [['clawback', reprise] as const] : []),
                  ...((payout.credit_amount ?? 0) > 0 ? [['credit', payout.credit_amount ?? 0] as const] : []),
                ] as const
              ).map(([key, amount]) => (
                <div key={key}>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t(key)}</dt>
                  <dd className="mt-0.5 tabular-nums text-foreground">
                    {formatCurrency(amount, locale, { currency })}
                  </dd>
                </div>
              ))}
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t('net')}</dt>
                <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                  {formatCurrency(payout.net_amount, locale, { currency })}
                </dd>
              </div>
              {payout.payment_method ? (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t('method')}</dt>
                  <dd className="mt-0.5 text-foreground">{tMethod(payout.payment_method)}</dd>
                </div>
              ) : null}
              {payout.destination_masked ? (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t('destination')}</dt>
                  <dd className="mt-0.5 text-foreground">{payout.destination_masked}</dd>
                </div>
              ) : plannedDestination && !sansVersement ? (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                    {approved ? t('approvedDestination') : t('plannedDestination')}
                  </dt>
                  <dd className="mt-0.5 text-foreground">{plannedDestination}</dd>
                </div>
              ) : null}
              {payout.transaction_id ? (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t('reference')}</dt>
                  <dd className="mt-0.5 text-foreground">{payout.transaction_id}</dd>
                </div>
              ) : null}
              {payout.processed_at ? (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t('processedOn')}</dt>
                  <dd className="mt-0.5 text-foreground">
                    {formatDate(payout.processed_at, locale)}
                  </dd>
                </div>
              ) : null}
              {payout.failed_reason ? (
                <div className="sm:col-span-2">
                  <dt className="text-xs uppercase tracking-wide text-destructive">{t('failedReason')}</dt>
                  <dd className="mt-0.5 text-foreground">{payout.failed_reason}</dd>
                </div>
              ) : null}
            </dl>

            {sansVersement ? (
              <p className="rounded-xl border border-border bg-muted/40 p-3 text-sm text-foreground">
                {reprise > 0
                  ? t('offsetByClawback', { amount: formatCurrency(reprise, locale, { currency }) })
                  : t('nothingToPay')}
              </p>
            ) : null}

            {sansApprobateur ? (
              <p className="rounded-xl border border-border bg-muted/40 p-3 text-sm text-foreground">
                {t('noApproverLeft')}
                {payout.other_preparer_available ? ` ${t('otherPreparerAvailable')}` : null}
              </p>
            ) : null}

            {mayApprove ? (
              <div className="space-y-2 rounded-xl border border-border bg-card p-3">
                {approbationRetenue && !sansApprobateur ? (
                  <p className="text-sm text-muted-foreground">{t('approveSelfRefused')}</p>
                ) : null}
                {approvesDestination && approvableDestinations.length > 0 ? (
                  <div>
                    <Label htmlFor="payout-approve-destination" className="mb-1.5 block text-xs font-medium">
                      {t('approveDestination')}
                    </Label>
                    <Select
                      value={approveDestinationValue === '' ? AUCUN : approveDestinationValue}
                      onValueChange={(next) => {
                        if (next !== null) setApproveDestinationId(next === AUCUN ? '' : next);
                      }}
                      items={optionsApprobation}
                    >
                      <SelectTrigger id="payout-approve-destination" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {optionsApprobation.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}
                {approvesDestination ? <EchecDeLecture lectures={[beneficiaryMethods]} /> : null}
                {sansVersement || approbationEnAttente || payout.payout_method_masked || approveDestinationValue !== '' ? null : (
                  <p className="text-sm text-muted-foreground">{t('approveWithoutDestination')}</p>
                )}
                <Button
                  type="button"
                  disabled={approbationRetenue || approbationEnAttente || approve.isPending}
                  onClick={() =>
                    void handleAction(() =>
                      approve.mutateAsync(
                        approveDestinationValue !== '' ? { payout_method_id: Number(approveDestinationValue) } : undefined,
                      ),
                    )
                  }
                >
                  {approve.isPending ? t('working') : t('approve')}
                </Button>
              </div>
            ) : null}

            {mayPay || gestes?.mark_failed || gestes?.cancel ? (
              <div className="space-y-3 rounded-xl border border-border bg-card p-3">
                {mayPay ? (
                  <>
                    {paiementRetenu ? (
                      <p className="text-sm text-muted-foreground">{t('paySelfRefused')}</p>
                    ) : null}
                    {sansVersement ? null : (
                      <>
                        <div>
                          <Label htmlFor="payout-pay-method" className="mb-1.5 block text-xs font-medium">
                            {t('method')}
                          </Label>
                          <Select
                            value={method === '' ? AUCUN : method}
                            onValueChange={(next) => {
                              if (next !== null) setPaymentMethod(next === AUCUN ? '' : next);
                            }}
                            items={optionsMoyen}
                          >
                            <SelectTrigger id="payout-pay-method" className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {optionsMoyen.map((o) => (
                                <SelectItem key={o.value} value={o.value}>
                                  {o.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        {needsDestination ? (
                          <div>
                            <Label htmlFor="payout-pay-destination" className="mb-1.5 block text-xs font-medium">
                              {t('payDestination')}
                            </Label>
                            {destinations.length > 0 ? (
                              <Select
                                value={destination ? String(destination.id) : ''}
                                onValueChange={(next) => {
                                  if (next !== null) setDestinationId(next);
                                }}
                                items={optionsDestination}
                              >
                                <SelectTrigger id="payout-pay-destination" className="w-full">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {optionsDestination.map((o) => (
                                    <SelectItem key={o.value} value={o.value}>
                                      {o.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ) : !destinationsLues ? (
                              // Déjà dite plus haut quand les deux gestes sont offerts ensemble.
                              approvesDestination ? null : <EchecDeLecture lectures={[beneficiaryMethods]} />
                            ) : (
                              <p className="text-sm text-muted-foreground">
                                {approved ? t('approvedDestinationOnly') : t('noVerifiedDestination')}
                              </p>
                            )}
                          </div>
                        ) : null}
                        <div>
                          <Label htmlFor="transaction-id" className="mb-1.5 block text-xs font-medium">
                            {isCash ? t('transactionIdOptional') : t('transactionId')}
                          </Label>
                          <Input
                            id="transaction-id"
                            profil="mots"
                            value={transactionId}
                            onChange={(e) => setTransactionId(e.target.value)}
                            placeholder={t('transactionIdPlaceholder')}
                          />
                        </div>
                        {isCash ? (
                          <div>
                            <Label htmlFor="cash-note" className="mb-1.5 block text-xs font-medium">
                              {t('cashNote')}
                            </Label>
                            <Input profil="phrase" id="cash-note" placeholder={t('cashNoteExemple')} value={cashNote} onChange={(e) => setCashNote(e.target.value)} />
                          </div>
                        ) : null}
                      </>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={markProcessed.isPending || paiementRetenu || !canMarkProcessed}
                        onClick={() =>
                          void handleAction(() =>
                            markProcessed.mutateAsync(
                              sansVersement
                                ? {}
                                : {
                                    payment_method: method,
                                    transaction_id: transactionId.trim() || undefined,
                                    notes: cashNote.trim() || undefined,
                                    payout_method_id: needsDestination ? destination?.id : undefined,
                                  },
                            ),
                          )
                        }
                      >
                        {markProcessed.isPending ? t('working') : t('markProcessed')}
                      </Button>
                    </div>
                  </>
                ) : null}
                {gestes?.mark_failed ? (
                  <div>
                    <Label htmlFor="failed-reason" className="mb-1.5 block text-xs font-medium">
                      {t('failedReason')}
                    </Label>
                    <Input
                      id="failed-reason"
                      profil="phrase"
                      value={failedReason}
                      onChange={(e) => setFailedReason(e.target.value)}
                      placeholder={t('failedReasonPlaceholder')}
                    />
                  </div>
                ) : null}
                {gestes?.mark_failed || gestes?.cancel ? (
                  <div className="flex flex-wrap gap-2">
                    {gestes.mark_failed ? (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={markFailed.isPending || !failedReason.trim()}
                        onClick={() =>
                          void handleAction(() =>
                            markFailed.mutateAsync({ failed_reason: failedReason.trim() }),
                          )
                        }
                      >
                        {markFailed.isPending ? t('working') : t('markFailed')}
                      </Button>
                    ) : null}
                    {gestes.cancel ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setAnnulation(true)}
                      >
                        {t('cancel')}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* TCK-4091 (P391.03) — le motif d'abord, comme « Refuser » de la file : l'API n'annule pas sans lui. */}
            {annulation && gestes?.cancel ? (
              <GesteMotive
                titre={t('annulation.titre')}
                effet={t('annulation.effet')}
                confirmer={t('annulation.confirmer')}
                fait={t('annulation.fait')}
                echec={t('actionFailed')}
                enCours={cancel.isPending}
                valider={async (reason) => {
                  await cancel.mutateAsync({ reason });
                  router.refresh();
                }}
                onFermer={() => setAnnulation(false)}
              />
            ) : null}

            {actionError ? (
              <p role="alert" className="text-sm text-destructive">
                {actionError}
              </p>
            ) : null}

            {avis.echec ? (
              <p role="alert" className="text-sm text-destructive">
                {t('echecAvis')}
              </p>
            ) : null}

            <div className="flex flex-wrap justify-end gap-2">
              {payout && aUnAvis(payout) ? (
                <Button
                  variant="outline"
                  type="button"
                  disabled={avis.enCours}
                  onClick={() =>
                    void avis.telecharger(
                      cheminApi`/api/payouts/${payout.id}/notice/pdf`,
                      t('nomDeLAvis', { reference: payout.reference_number || String(payout.id) }),
                    )
                  }
                >
                  <Download aria-hidden="true" />
                  {t('avis')}
                </Button>
              ) : null}
              <Button variant="ghost" type="button" onClick={onClose}>
                {t('close')}
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
