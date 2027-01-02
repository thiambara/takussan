'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Download } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/context/AuthContext';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { ApiError } from '@/lib/api';
import { appelDirect } from '@/lib/appel-direct';
import { formatCurrency } from '@/lib/format';
import { direLesMontants, montantsDe, sommerParDevise, unMontantPositif, type MontantEnDevise } from '@/lib/format/par-devise';
import { DATE_COURTE, useFormatteurs } from '@/lib/format/useFormatteurs';
import { useOwnerStatement } from '@/lib/queries/payments';
import type { Locale } from '@/i18n/config';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';
import type { CleDuReleve } from '@/types/invoice';

/** TCK-2321 — le libellé de chaque total que le rectificatif peut faire bouger. */
const LIBELLE_DU_TOTAL: Record<CleDuReleve, string> = {
  gross: 'gross',
  commission: 'commission',
  fees: 'fees',
  net: 'net',
  paid_out: 'paidOut',
  clawback: 'clawback',
  credit: 'credit',
};

/**
 * TCK-594 (ADR-0039 §3) — le relevé de gérance, à côté des versements du bailleur.
 *
 * Ce qui a été encaissé pour lui, ce que l'agence a retenu (commission, interventions refacturées),
 * le net, et ce qui lui a déjà été versé — pour un mois, ou pour l'année (l'attestation annuelle).
 * Le PDF et le CSV lisent le MÊME calcul que l'écran : ils se téléchargent avec le jeton de session,
 * l'URL seule ne suffit pas.
 *
 * TCK-1016 — avec `landlordId`, le relevé de ce bailleur, ouvert au personnel depuis le dialogue de
 * reversement ; sans lui, celui du lecteur.
 */
interface OwnerStatementPanelProps {
  readonly landlordId?: number;
  /** `YYYY-MM` — le mois affiché à l'ouverture ; le mois courant sinon. */
  readonly initialMonth?: string;
}

export function OwnerStatementPanel({ landlordId, initialMonth }: OwnerStatementPanelProps = {}) {
  const t = useTranslations('payments.ownerStatement');
  const locale = useLocale() as Locale;
  const fmt = useFormatteurs();
  const messageErreur = useMessageErreurApi();
  const { token } = useAuth();
  const [month, setMonth] = useState(() => initialMonth ?? new Date().toISOString().slice(0, 7));
  const [annual, setAnnual] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<'pdf' | 'csv' | null>(null);

  const period = annual ? month.slice(0, 4) : month;
  useLecturesDuServeur();
  const { data, isLoading, isError, error } = useOwnerStatement(period, landlordId);
  useAttendreLesLectures();
  const statement = data?.data;
  const currency = statement?.currency || 'XOF';
  const dire = (amount: number, devise?: string | null) => formatCurrency(amount, locale, { currency: devise || currency });
  // P268.01 — un montant par devise, celle de l'agence d'abord.
  const money = (amounts: readonly MontantEnDevise[]) => direLesMontants(amounts, dire);
  const total = (key: CleDuReleve) => montantsDe({ ...statement?.totals, other_currencies: statement?.other_currencies }, key, currency);
  const retained = (key: CleDuReleve) => money(total(key).map((m) => ({ ...m, montant: -m.montant })));
  const lateFees = montantsDe(statement?.late_fees_outstanding ?? {}, 'amount', currency);

  // P351.01 (ADR-0159) — ce que le bailleur a reçu lui-même : dit à part, dans aucun total.
  const recus = statement?.lines?.received_by_landlord ?? [];
  const recusParLui = sommerParDevise(recus.map((r) => ({ currency: r.currency, montant: r.amount })), currency);
  const commissionDue = sommerParDevise(recus.map((r) => ({ currency: r.currency, montant: r.commission })), currency);

  const download = async (format: 'pdf' | 'csv') => {
    setDownloading(format);
    setDownloadError(null);
    try {
      const bailleur = landlordId !== undefined ? `&landlord_id=${landlordId}` : '';
      const { url, autorisation } = appelDirect(`/api/owner-statements/${format}?period=${encodeURIComponent(period)}${bailleur}`, token);
      const response = await fetch(url, {
        headers: {
          Accept: format === 'pdf' ? 'application/pdf' : 'text/csv',
          'Accept-Language': locale,
          ...autorisation,
        },
      });
      if (!response.ok) {
        throw new ApiError(response.status, await response.json().catch(() => null));
      }
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `releve-${period}.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (err) {
      setDownloadError(messageErreur(err, t('downloadFailed')));
    } finally {
      setDownloading(null);
    }
  };

  return (
    <section aria-labelledby="owner-statement-title" className="space-y-4 rounded-xl bg-card p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="owner-statement-title" className="text-base font-semibold text-foreground">
            {t('title')}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">{t('description')}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="owner-statement-month" className="mb-1 block text-xs font-medium text-muted-foreground">
              {t('month')}
            </label>
            <Input
              id="owner-statement-month"
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
              className="w-44"
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={annual}
              onChange={(event) => setAnnual(event.target.checked)}
              className="size-4 rounded border-input accent-primary"
            />
            {t('annual')}
          </label>
        </div>
      </div>

      {isLoading ? <Skeleton className="h-24 rounded-lg" /> : null}
      {isError ? (
        <p role="alert" className="text-sm text-destructive">
          {messageErreur(error, t('unavailable'))}
        </p>
      ) : null}

      {statement ? (
        <>
          <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-5">
            <Total label={t('gross')} value={money(total('gross'))} />
            <Total label={t('commission')} value={retained('commission')} />
            <Total label={t('fees')} value={retained('fees')} />
            {unMontantPositif(total('clawback')) ? <Total label={t('clawback')} value={retained('clawback')} /> : null}
            {unMontantPositif(total('credit')) ? <Total label={t('credit')} value={money(total('credit'))} /> : null}
            <Total label={t('net')} value={money(total('net'))} strong />
            <Total label={t('paidOut')} value={money(total('paid_out'))} />
            {/* P206.03 (ADR-0057, amendement du 2026-10-24) — à part de l'impayé, qui ne les compte pas. */}
            {unMontantPositif(lateFees) ? (
              <Total label={t('lateFeesOutstanding')} value={money(lateFees)} />
            ) : null}
          </dl>
          {recus.length > 0 ? (
            <p className="text-sm text-foreground">
              {t(landlordId === undefined ? 'receivedByYou' : 'receivedByLandlord', { amount: money(recusParLui), commission: money(commissionDue) })}
            </p>
          ) : null}
          {/* P355.01, P355.04 — comprises dans l'encaissé, dites chacune sur sa ligne. */}
          {statement.lines?.lease_invoices?.map((l) => (
            <p key={l.id} className="text-xs text-muted-foreground">
              {t(`leaseInvoice.${l.payment_type}`, { reference: l.lease_reference ?? `#${l.lease_id}` })} : {dire(l.amount, l.currency)}
            </p>
          ))}
          {/* TCK-2321 (P177.05) — un mois envoyé se lit tel qu'il a été envoyé, et ce qui a été
              écrit depuis vient à part, en rectificatif. */}
          {statement.snapshot ? (
            <p className="text-xs text-muted-foreground">
              {t('sentOn', { date: fmt.date(statement.snapshot.sent_at, DATE_COURTE) })}
            </p>
          ) : null}
          {statement.rectification ? (
            <div role="status" className="space-y-2 rounded-lg border border-border/60 bg-muted/20 p-3 text-sm">
              <p className="font-medium text-foreground">
                {t('rectificationTitle', { date: fmt.date(statement.rectification.as_of, DATE_COURTE) })}
              </p>
              <p className="text-xs text-muted-foreground">{t('rectificationIntro')}</p>
              <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
                {(Object.keys(LIBELLE_DU_TOTAL) as CleDuReleve[]).map((key) => {
                  const gaps = montantsDe(
                    { ...statement.rectification?.delta, other_currencies: statement.rectification?.delta_other_currencies },
                    key,
                    currency,
                  ).filter((gap) => gap.montant !== 0);
                  if (gaps.length === 0) return null;
                  const value = gaps.map((gap) => `${gap.montant > 0 ? '+' : ''}${dire(gap.montant, gap.currency)}`).join(' ');
                  return <Total key={key} label={t(LIBELLE_DU_TOTAL[key])} value={value} />;
                })}
              </dl>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={downloading !== null} onClick={() => void download('pdf')}>
              <Download className="mr-1 size-4" aria-hidden="true" />
              {t('downloadPdf')}
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={downloading !== null} onClick={() => void download('csv')}>
              <Download className="mr-1 size-4" aria-hidden="true" />
              {t('downloadCsv')}
            </Button>
            {downloadError ? (
              <span role="alert" className="text-xs text-destructive">
                {downloadError}
              </span>
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  );
}

function Total({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className={strong ? 'mt-0.5 text-right font-semibold tabular-nums text-foreground md:text-left' : 'mt-0.5 text-right tabular-nums text-foreground md:text-left'}>
        {value}
      </dd>
    </div>
  );
}
