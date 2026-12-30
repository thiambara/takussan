'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EchecDeLecture } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { useApiQuery } from '@/hooks/useApiQuery';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { codeMetierDe } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/format';
import { bailleursKeys } from '@/lib/queries/cles-des-familles';
import { OWNER_PROFILE_FIELDS, raisonSocialeDe, type OwnerProfileSummary } from '@/lib/queries/owners';
import { useCreatePayout, usePayoutPreparation, useUnverifyPayoutMethod, useVerifyPayoutMethod } from '@/lib/queries/payments';
import type { PaginatedResponse } from '@/types/api';
import type { PayoutPreparation } from '@/types/invoice';
import type { Locale } from '@/i18n/config';

import { PAYMENT_METHOD_VALUES } from './constants';
import { OwnerStatementPanel } from './OwnerStatementPanel';

interface CreatePayoutDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onCreated?: (payoutId: number) => void;
  /**
   * TCK-2641 — ouvert depuis la fiche d'un bailleur : ce bailleur (`landlord_id`, l'id de son
   * compte) et les bornes du mois du relevé, présélectionnés. La préparation part aussitôt
   * (`GET /api/payouts/preparation`). Fermer le dialogue y revient ; sans ces props, rien ne change.
   */
  readonly bailleurInitial?: number;
  readonly periodeInitiale?: { readonly du: string; readonly au: string };
}

type PlatformFeeLine = { id: number } & Partial<Pick<PayoutPreparation['lines']['lease_payments'][number], 'settled_by_platform' | 'platform_fee' | 'platform_fee_rate' | 'agency_received'>>;

/** Valeur repère de « aucune » : une valeur vide n'est pas une option du Select. */
const AUCUN = '__none__';

function ownerName(owner: OwnerProfileSummary): string {
  // TCK-2136 (P220.06) — le nom du compte, puis celui de l'invitation : `''` (compte créé par
  // téléphone) ne bloque plus le repli, comme le faisait `??`.
  const compte = `${owner.user?.first_name ?? ''} ${owner.user?.last_name ?? ''}`.trim();
  const invitation = `${owner.metadata?.first_name ?? ''} ${owner.metadata?.last_name ?? ''}`.trim();
  const personne = compte || invitation || owner.user?.email || owner.metadata?.email || `#${owner.user_id}`;
  // P234.06 (TCK-2315) — une société en tête, la personne ensuite (TCK-1323), sur une ligne : une
  // option de liste n'en a qu'une.
  const raison = raisonSocialeDe(owner);
  return raison ? `${raison} — ${personne}` : personne;
}

/**
 * TCK-594 (ADR-0039 §1) — préparer un reversement, c'est CHOISIR un bailleur et une période, puis
 * LIRE le calcul : les loyers et réservations encaissés, la commission ligne par ligne, les frais
 * d'intervention imputés, le net. Aucun montant ne se saisit ; le serveur recalcule tout à la
 * création depuis les identifiants cités.
 */
export function CreatePayoutDialog({ open, onOpenChange, onCreated, bailleurInitial, periodeInitiale }: CreatePayoutDialogProps) {
  const locale = useLocale() as Locale;
  const t = useTranslations('payments.payoutDialog');
  const tMethod = useTranslations('payments.methods');
  const tKind = useTranslations('payments.payoutMethodKinds');
  const messageErreur = useMessageErreurApi();
  const { user } = useAuth();
  const agencyId = user?.agency_id ?? null;

  const [landlordId, setLandlordId] = useState(bailleurInitial !== undefined ? String(bailleurInitial) : '');
  const [periodStart, setPeriodStart] = useState(periodeInitiale?.du ?? '');
  const [periodEnd, setPeriodEnd] = useState(periodeInitiale?.au ?? '');
  // VERIF-594 N-1 — `null` : pas encore choisie. La destination par défaut du bénéficiaire, si elle
  // est vérifiée pour l'agence, est alors présélectionnée (le serveur la prend de même).
  const [payoutMethodChoice, setPayoutMethodId] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  // TCK-1016 (P50.04) — le relevé du mois du bailleur choisi, lu avant de reverser.
  const [statementOpen, setStatementOpen] = useState(false);
  // TCK-3583 (P293.07) — la destination dont le retrait attend sa confirmation, puis le constat du retrait.
  const [aRetirer, setARetirer] = useState<number | null>(null);
  const [verificationRetiree, setVerificationRetiree] = useState(false);

  const owners = useApiQuery<PaginatedResponse<OwnerProfileSummary>>(
    [...bailleursKeys.all(), 'payout-dialog', agencyId],
    '/api/owners',
    {
      params: {
        fields: { owner_profiles: OWNER_PROFILE_FIELDS },
        include: ['user'],
        // P120.04 (TCK-1528) — un bailleur `inactive` peut avoir des loyers encaissés à reverser :
        // `PayoutService::create` l'accepte sans filtre de statut (TCK-587). Décision du porteur
        // (2026-10-22) : `active` et `inactive`, ni `blocked` ni `draft`.
        filter: { agency_id: agencyId ?? undefined, status: ['active', 'inactive'] },
        per_page: 100,
      },
      enabled: open && agencyId !== null,
    },
  );

  const preparation = usePayoutPreparation({
    landlord_id: landlordId ? Number(landlordId) : undefined,
    period_start: periodStart || undefined,
    period_end: periodEnd || undefined,
  });
  const createPayout = useCreatePayout();
  const verifyMethod = useVerifyPayoutMethod();
  const unverifyMethod = useUnverifyPayoutMethod();

  const prep = preparation.data?.data;
  const currency = prep?.currency ?? 'XOF';
  const money = (amount: number) => formatCurrency(amount, locale, { currency });
  // P206.01 — la pénalité de retard réglée est une ligne du reversement.
  const lateFees = prep?.lines.late_fees ?? [];
  const credits = prep?.credits ?? [];
  const recusParLeBailleur = prep?.received_by_landlord ?? [];
  // P355.01, P355.04 — l'indemnité de départ et la part retenue sur la caution.
  const factures = prep?.lines.lease_invoices ?? [];
  const lineCount = prep
    ? prep.lines.lease_payments.length + prep.lines.booking_payments.length + prep.lines.service_provider_bills.length + lateFees.length + factures.length + credits.length
    : 0;
  // TCK-2074 (P178.03, décision du porteur du 2026-10-23) — l'agence porte la commission de la
  // plateforme sur ce que celle-ci a encaissé : la préparation la montre, et avertit sans bloquer
  // quand la commission prise au bailleur est inférieure.
  const belowPlatformFee = prep
    ? [...prep.lines.lease_payments, ...prep.lines.booking_payments, ...factures].filter((l) => l.commission_below_platform_fee).length
    : 0;
  const platformFeeNote = (l: PlatformFeeLine) =>
    l.settled_by_platform && typeof l.platform_fee === 'number' ? (
      <span className="block text-xs text-muted-foreground">
        {t('platformFeeLine', {
          amount: money(l.platform_fee),
          rate: l.platform_fee_rate ?? 0,
          received: money(l.agency_received ?? 0),
        })}
      </span>
    ) : null;
  // TCK-2076 (P178.04, décision du porteur du 2026-10-23) — un seul libellé, « encaissé par la
  // plateforme », pour la pièce que la plateforme a encaissée puis reversée à l'agence.
  const settledByPlatformLabel = (l: PlatformFeeLine) =>
    l.settled_by_platform ? (
      <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{t('settledByPlatform')}</span>
    ) : null;
  // TCK-594 (ADR-0039 §6) — l'agence vérifie la destination qu'elle va payer : le titulaire la
  // déclare, quelqu'un d'autre la confirme (le serveur refuse au titulaire de se vérifier lui-même).
  const defaultVerified = prep?.payout_methods.find((m) => m.is_default && m.verified);
  const payoutMethodId = payoutMethodChoice ?? (defaultVerified ? String(defaultVerified.id) : '');
  const selectedMethod = prep?.payout_methods.find((m) => String(m.id) === payoutMethodId);
  const optionsBailleur = [
    { value: AUCUN, label: t('landlordPlaceholder') },
    ...(owners.data?.data ?? [])
      .filter((o) => o.user_id !== null)
      .map((o) => ({ value: String(o.user_id), label: ownerName(o) })),
  ];
  const optionsDestination = [
    { value: AUCUN, label: t('destinationNone') },
    ...(prep?.payout_methods ?? []).map((m) => ({
      value: String(m.id),
      label: t('destinationOption', {
        kind: tKind(m.kind),
        masked: m.masked_identifier ?? '',
        state: m.verified ? t('verified') : t('unverified'),
      }),
    })),
  ];
  const optionsMoyen = [
    { value: AUCUN, label: tMethod('none') },
    ...PAYMENT_METHOD_VALUES.map((value) => ({ value, label: tMethod(value) })),
  ];
  const choisirDestination = (id: string | null) => {
    setPayoutMethodId(id);
    setARetirer(null);
    setVerificationRetiree(false);
  };
  const retirerLaVerification = async (id: number) => {
    setError(null);
    try {
      await unverifyMethod.mutateAsync({ id });
      // Elle ne se paie plus : elle ne reste pas choisie pour le reversement qu'on prépare.
      choisirDestination('');
      setVerificationRetiree(true);
    } catch (e) {
      setError(messageErreur(e, t('unverifyFailed')));
    }
  };
  const verifyDestination = async (id: number) => {
    setError(null);
    try {
      await verifyMethod.mutateAsync({ id });
    } catch (e) {
      setError(messageErreur(e, t('verifyFailed')));
    }
  };
  // P362.02 (ADR-0174) — l'argent d'une vente conclue n'est ni un loyer ni une caution, et son taux se déduit d'un montant.
  const deVente = (l: { payment_type: string | null }) => l.payment_type === 'sale_price' || l.payment_type === 'deposit';
  // P281.10 (TCK-3477) — ce que le calcul écarte se dit sous lui, avec sa raison.
  const LIGNE_EN_ATTENTE = { lease_payment: 'leaseLine', booking_payment: 'bookingLine', late_fee: 'lateFeeLine', lease_invoice: 'leaseInvoiceLine' } as const;
  const retenues = prep
    ? [
        ...prep.awaiting_platform.map((p) => ({ ...p, raison: t('awaitingPlatform') })),
        ...prep.held_for_refund.map((p) => ({ ...p, kind: 'booking_payment' as const, reference: p.booking_reference, raison: t('heldForRefund') })),
      ]
    : [];
  const canSubmit = prep !== undefined && lineCount > 0 && prep.totals.net >= 0 && !createPayout.isPending;

  const reset = () => {
    setLandlordId(bailleurInitial !== undefined ? String(bailleurInitial) : '');
    setPeriodStart(periodeInitiale?.du ?? '');
    setPeriodEnd(periodeInitiale?.au ?? '');
    choisirDestination(null);
    setPaymentMethod('');
    setScheduledAt('');
    setNotes('');
    setError(null);
    setStatementOpen(false);
  };

  const submit = async () => {
    if (!prep) return;
    setError(null);
    try {
      const res = await createPayout.mutateAsync({
        landlord_id: prep.landlord_id,
        lease_payment_ids: prep.lines.lease_payments.map((l) => l.id),
        booking_payment_ids: prep.lines.booking_payments.map((l) => l.id),
        service_provider_bill_ids: prep.lines.service_provider_bills.map((l) => l.id),
        late_fee_lease_payment_ids: lateFees.map((l) => l.id),
        invoice_ids: factures.map((l) => l.id),
        expected_net: prep.totals.net,
        period_start: prep.period_start,
        period_end: prep.period_end,
        payout_method_id: payoutMethodId ? Number(payoutMethodId) : undefined,
        payment_method: paymentMethod || undefined,
        scheduled_at: scheduledAt || undefined,
        notes: notes || undefined,
      });
      reset();
      onOpenChange(false);
      onCreated?.(res.data.id);
    } catch (e) {
      setError(messageErreur(e, t('createFailed')));
      // P283.03 (TCK-3481) — le net lu n'est plus le bon : le calcul se relit sous le message.
      if (codeMetierDe(e) === 'payout.net_changed') void preparation.refetch();
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="payout-landlord">{t('landlord')}</Label>
              <Select
                value={landlordId === '' ? AUCUN : landlordId}
                disabled={owners.isLoading}
                onValueChange={(next) => {
                  if (next === null) return;
                  setLandlordId(next === AUCUN ? '' : next);
                  choisirDestination(null);
                }}
                items={optionsBailleur}
              >
                <SelectTrigger id="payout-landlord" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {optionsBailleur.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <EchecDeLecture lectures={[owners]} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="payout-period-start">{t('periodStart')}</Label>
              <Input
                id="payout-period-start"
                type="date"
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="payout-period-end">{t('periodEnd')}</Label>
              <Input
                id="payout-period-end"
                type="date"
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
              />
            </div>
          </div>

          {landlordId ? (
            <div className="space-y-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-expanded={statementOpen}
                onClick={() => setStatementOpen((ouvert) => !ouvert)}
              >
                {t('viewStatement')}
              </Button>
              {statementOpen ? (
                <OwnerStatementPanel
                  key={landlordId}
                  landlordId={Number(landlordId)}
                  initialMonth={periodStart ? periodStart.slice(0, 7) : undefined}
                />
              ) : null}
            </div>
          ) : null}

          {preparation.isError ? (
            <p role="alert" className="rounded-xl bg-card p-3 text-sm text-destructive">
              {messageErreur(preparation.error, t('preparationFailed'))}
            </p>
          ) : preparation.isFetching ? (
            <div className="h-24 animate-pulse rounded-xl bg-card" aria-busy="true" />
          ) : prep ? (
            <section aria-labelledby="payout-calculation" className="space-y-3">
              <h3 id="payout-calculation" className="text-sm font-semibold text-foreground">
                {t('calculation')}
              </h3>
              {lineCount === 0 ? (
                <p className="text-sm text-muted-foreground">{t('nothingToPay')}</p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-sm">
                    <thead className="bg-card text-xs text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">{t('colItem')}</th>
                        <th className="px-3 py-2 text-left font-medium">{t('colDate')}</th>
                        <th className="px-3 py-2 text-right font-medium">{t('colAmount')}</th>
                        <th className="px-3 py-2 text-right font-medium">{t('colCommission')}</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {prep.lines.lease_payments.map((l) => (
                        <tr key={`lp-${l.id}`} className="border-t border-border">
                          <td className="px-3 py-2">
                            <span>{deVente(l) ? t('saleLine', { reference: l.lease_reference ?? `#${l.lease_id}` }) : t('leaseLine', { nature: l.payment_type ?? 'rent', reference: l.lease_reference ?? `#${l.lease_id}` })}</span>
                            {settledByPlatformLabel(l)}
                          </td>
                          <td className="px-3 py-2">{l.paid_at ? formatDate(l.paid_at, locale) : '—'}</td>
                          <td className="px-3 py-2 text-right">{money(l.amount)}</td>
                          <td className="px-3 py-2 text-right">
                            {money(l.commission)}{' '}
                            <span className="text-xs text-muted-foreground">
                              {t(deVente(l) ? 'rateFromContract' : l.commission_rate_source === 'lease' ? 'rateFromLease' : 'rateFromAgency', {
                                rate: Math.round(l.commission_rate * 100) / 100,
                              })}
                            </span>
                            {platformFeeNote(l)}
                          </td>
                        </tr>
                      ))}
                      {[...lateFees.map((l) => ({ ...l, cle: `lf-${l.id}`, libelle: 'lateFeeLine' as const })),
                        ...factures.map((l) => ({ ...l, cle: `li-${l.id}`, libelle: l.payment_type === 'exit_penalty' ? ('exitPenaltyLine' as const) : ('depositRetentionLine' as const) })),
                      ].map((l) => (
                        <tr key={l.cle} className="border-t border-border">
                          <td className="px-3 py-2">
                            {t(l.libelle, { reference: l.lease_reference ?? `#${l.lease_id}` })}
                            {settledByPlatformLabel(l)}
                          </td>
                          <td className="px-3 py-2">{l.paid_at ? formatDate(l.paid_at, locale) : '—'}</td>
                          <td className="px-3 py-2 text-right">{money(l.amount)}</td>
                          <td className="px-3 py-2 text-right">
                            {money(l.commission)}{' '}
                            <span className="text-xs text-muted-foreground">
                              {t(l.commission_rate_source === 'lease' ? 'rateFromLease' : 'rateFromAgency', {
                                rate: l.commission_rate,
                              })}
                            </span>
                            {platformFeeNote(l)}
                          </td>
                        </tr>
                      ))}
                      {prep.lines.booking_payments.map((l) => (
                        <tr key={`bp-${l.id}`} className="border-t border-border">
                          <td className="px-3 py-2">
                            <span>{t('bookingLine', { reference: l.booking_reference ?? `#${l.booking_id}` })}</span>
                            {settledByPlatformLabel(l)}
                          </td>
                          <td className="px-3 py-2">{l.paid_at ? formatDate(l.paid_at, locale) : '—'}</td>
                          <td className="px-3 py-2 text-right">{money(l.amount)}</td>
                          <td className="px-3 py-2 text-right">
                            {money(l.commission)}
                            {platformFeeNote(l)}
                          </td>
                        </tr>
                      ))}
                      {prep.lines.service_provider_bills.map((l) => (
                        <tr key={`sb-${l.id}`} className="border-t border-border">
                          <td className="px-3 py-2">
                            {t('billLine', { reference: l.reference_number ?? `#${l.id}` })}
                          </td>
                          <td className="px-3 py-2">—</td>
                          <td className="px-3 py-2 text-right">{money(-l.amount)}</td>
                          <td className="px-3 py-2 text-right">—</td>
                        </tr>
                      ))}
                      {/* P351.03 (ADR-0159, point 5) — ce que l'agence rend au bailleur, sur sa propre ligne. */}
                      {credits.map((c) => (
                        <tr key={`cr-${c.id}`} className="border-t border-border">
                          <td className="px-3 py-2">
                            {t(c.part === 'booking_refund' ? 'creditBooking' : 'creditCommission', { reference: c.reference_number ?? `#${c.id}` })}
                          </td>
                          <td className="px-3 py-2">{formatDate(c.credited_at, locale)}</td>
                          <td className="px-3 py-2 text-right">{formatCurrency(c.amount, locale, { currency: c.currency })}</td>
                          <td className="px-3 py-2 text-right">—</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <dl className="grid gap-2 rounded-xl bg-card p-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                {(
                  [
                    ['gross', prep.totals.gross],
                    ['commission', prep.totals.commission],
                    ['fees', prep.totals.fees],
                    // P281.01 (TCK-3473) — la reprise d'un remboursement, seulement quand il y en a une : le net en est déduit.
                    ...(prep.totals.clawback > 0 ? [['clawback', prep.totals.clawback] as const] : []),
                    ...((prep.totals.credit ?? 0) > 0 ? [['credit', prep.totals.credit ?? 0] as const] : []),
                    ['net', prep.totals.net],
                    // TCK-2074 (P178.03) — montrée seulement quand une pièce est passée par la plateforme.
                    ...(prep.totals.platform_fee > 0 ? [['platformFeeTotal', prep.totals.platform_fee] as const] : []),
                  ] as const
                ).map(([key, amount]) => (
                  <div key={key}>
                    <dt className="text-muted-foreground">{t(key)}</dt>
                    <dd className="text-right text-sm font-semibold tabular-nums text-foreground">
                      {money(amount)}
                    </dd>
                    {/* P268.01 — les pièces d'une autre devise : lues, jamais dans ce reversement. */}
                    {key === 'platformFeeTotal' || key === 'clawback' || key === 'credit'
                      ? null
                      : (prep.other_currencies ?? []).map((autre) => (
                          <dd key={autre.currency} className="text-right tabular-nums text-muted-foreground" data-slot="autre-devise">
                            {formatCurrency(autre[key] ?? 0, locale, { currency: autre.currency })}
                          </dd>
                        ))}
                  </div>
                ))}
              </dl>

              {/* TCK-4012 — la dette que ce calcul n'absorbe pas, même sans aucune pièce à reverser. */}
              {prep.clawback_outstanding > prep.totals.clawback ? (
                <p role="status" className="rounded-xl border border-border bg-card p-3 text-sm text-foreground">
                  {t('clawbackOutstanding', { amount: money(prep.clawback_outstanding - prep.totals.clawback) })}
                </p>
              ) : null}

              {lineCount > 0 && prep.totals.net < 0 ? (
                <p role="alert" className="rounded-xl border border-border bg-card p-3 text-sm text-destructive">
                  {t('netNegative')}
                </p>
              ) : null}

              {retenues.length > 0 ? (
                <section aria-labelledby="payout-retenues" className="space-y-2 rounded-xl border border-border p-3">
                  <h4 id="payout-retenues" className="text-xs font-medium text-muted-foreground">
                    {t('heldBack')}
                  </h4>
                  <ul className="space-y-2 text-sm">
                    {retenues.map((p) => (
                      <li key={`${p.raison}-${p.kind}-${p.id}`} className="flex flex-wrap items-baseline justify-between gap-x-4">
                        <span>
                          {t(LIGNE_EN_ATTENTE[p.kind], { nature: ('payment_type' in p ? p.payment_type : null) ?? 'rent', reference: p.reference ?? `#${p.id}` })}
                          <span className="block text-xs text-muted-foreground">
                            {p.paid_at ? `${p.raison} · ${formatDate(p.paid_at, locale)}` : p.raison}
                          </span>
                        </span>
                        <span className="tabular-nums">{formatCurrency(p.amount, locale, { currency: p.currency })}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {recusParLeBailleur.length > 0 ? (
                <section aria-labelledby="payout-recus-par-le-bailleur" className="space-y-2 rounded-xl border border-border p-3">
                  <h4 id="payout-recus-par-le-bailleur" className="text-xs font-medium text-muted-foreground">
                    {t('receivedByLandlord')}
                  </h4>
                  <ul className="space-y-2 text-sm">
                    {recusParLeBailleur.map((p) => (
                      <li key={`${p.kind}-${p.id}`} className="flex flex-wrap items-baseline justify-between gap-x-4">
                        <span>
                          {t(LIGNE_EN_ATTENTE[p.kind], { nature: p.payment_type ?? 'rent', reference: p.reference_number ?? `#${p.id}` })}
                          <span className="block text-xs text-muted-foreground">
                            {t('receivedByLandlordCommission', { amount: formatCurrency(p.commission, locale, { currency: p.currency }) })}
                            {p.paid_at ? ` · ${formatDate(p.paid_at, locale)}` : null}
                          </span>
                        </span>
                        <span className="tabular-nums">{formatCurrency(p.amount, locale, { currency: p.currency })}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {belowPlatformFee > 0 ? (
                <p role="status" className="rounded-xl border border-border bg-card p-3 text-sm text-foreground">
                  {t('commissionBelowPlatformFee', { count: belowPlatformFee })}
                </p>
              ) : null}

              {prep.requires_approval ? (
                <p className="rounded-xl border border-border bg-card p-3 text-sm text-foreground">
                  {t('requiresApproval', { threshold: money(prep.approval_threshold ?? 0), days: prep.approval_window_days })}
                </p>
              ) : null}

              <div className="grid gap-4 lg:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="payout-destination">{t('destination')}</Label>
                  <Select
                    value={payoutMethodId === '' ? AUCUN : payoutMethodId}
                    onValueChange={(next) => {
                      if (next !== null) choisirDestination(next === AUCUN ? '' : next);
                    }}
                    items={optionsDestination}
                  >
                    <SelectTrigger id="payout-destination" className="w-full">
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
                  {selectedMethod && !selectedMethod.verified ? (
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">{t('unverifiedHint')}</p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={verifyMethod.isPending}
                        onClick={() => void verifyDestination(selectedMethod.id)}
                      >
                        {t('verifyDestination')}
                      </Button>
                    </div>
                  ) : null}
                  {selectedMethod?.verified ? (
                    <div className="space-y-1">
                      {selectedMethod.verified_by ? (
                        <p className="text-xs text-muted-foreground">{t('verifiedBy', { name: selectedMethod.verified_by.name })}</p>
                      ) : null}
                      {aRetirer === selectedMethod.id ? (
                        <div role="group" aria-label={t('unverifyDestination')} className="space-y-2">
                          <p className="text-xs text-foreground">{t('unverifyConsequence')}</p>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              disabled={unverifyMethod.isPending}
                              onClick={() => void retirerLaVerification(selectedMethod.id)}
                            >
                              {t('unverifyConfirm')}
                            </Button>
                            <Button type="button" variant="ghost" size="sm" onClick={() => setARetirer(null)}>
                              {t('unverifyKeep')}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <Button type="button" variant="outline" size="sm" onClick={() => setARetirer(selectedMethod.id)}>
                          {t('unverifyDestination')}
                        </Button>
                      )}
                    </div>
                  ) : null}
                  {verificationRetiree ? (
                    <p role="status" className="text-xs text-muted-foreground">
                      {t('unverifyDone')}
                    </p>
                  ) : null}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="payout-method">{t('method')}</Label>
                  <Select
                    value={paymentMethod === '' ? AUCUN : paymentMethod}
                    onValueChange={(next) => {
                      if (next !== null) setPaymentMethod(next === AUCUN ? '' : next);
                    }}
                    items={optionsMoyen}
                  >
                    <SelectTrigger id="payout-method" className="w-full">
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
                <div className="space-y-2">
                  <Label htmlFor="payout-scheduled">{t('scheduledAt')}</Label>
                  <Input
                    id="payout-scheduled"
                    type="date"
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="payout-notes">{t('notes')}</Label>
                <Textarea profil="texte-long" id="payout-notes" placeholder={t('notesExemple')} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
            </section>
          ) : (
            <p className="text-sm text-muted-foreground">{t('chooseFirst')}</p>
          )}

          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('cancel')}
            </Button>
            <Button type="button" disabled={!canSubmit} onClick={() => void submit()}>
              {createPayout.isPending ? t('creating') : t('submit')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
