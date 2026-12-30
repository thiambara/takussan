'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useMesPaiements } from '@/lib/navigation/mes-paiements';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { Button } from '@/components/ui/button';

import { useToast } from '@/components/ui/toast';
import { useCancelEarlyTermination } from '@/lib/queries/leases';
import type { Lease } from '@/types/lease';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';

import { RenoncerALIndemnite } from './fiche/RenoncerALIndemnite';

interface EarlyTerminationBannerProps {
  readonly lease: Lease;
  /**
   * `abilities.cancel_early_termination` : chaque partie n'annule que sa propre demande, l'agence la
   * sienne et celle du bailleur (TCK-3902). L'API en juge ; le bandeau la suit.
   */
  readonly canCancel?: boolean;
  /**
   * TCK-2645 — le lecteur est le locataire de CE bail (`abilities.give_notice`, décision 12) : il va
   * à sa page de paiements. Lu sur les capacités du bail, plus sur `user.roles` (P2 de l'audit).
   */
  readonly locataire?: boolean;
}

/**
 * TCK-1827 (P183.04) — jours calendaires entre aujourd'hui (UTC) et la date `Y-m-d`, comparés
 * littéralement (ADR-0018) : l'API accepte l'annulation tant que la date effective est postérieure
 * au jour UTC (`EarlyTerminationService`). Ramener l'une des deux dates à minuit LOCAL faisait
 * perdre un jour à un navigateur hors d'UTC.
 */
function daysFromTodayTo(iso: string): number {
  const today = new Date().toISOString().slice(0, 10);
  return Math.round((Date.parse(iso.slice(0, 10)) - Date.parse(today)) / 86_400_000);
}

/**
 * TCK-090 — Banner shown on the lease detail page when an early-termination
 * request is in flight. Displays the countdown to the effective date, the
 * penalty amount, a link to the linked invoice, and a cancel button visible
 * while the cancellation window is still open.
 *
 * The component intentionally swallows API errors into a local toast rather
 * than throwing — failing to cancel a termination shouldn't take down the
 * detail page. The banner state is refreshed via React-Query invalidation
 * triggered by the mutation hook.
 */
export function EarlyTerminationBanner({ lease, canCancel = true, locataire = false }: EarlyTerminationBannerProps) {
  const t = useTranslations('lease.early_termination');
  const vente = lease.type === 'sale'; // TCK-3780 — une vente s'annule, et se maintient.
  const fmt = useFormatteurs();
  const mesPaiements = useMesPaiements();
  const messageErreur = useMessageErreurApi();
  const cancel = useCancelEarlyTermination(lease.id);
  const toast = useToast();
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [renonce, setRenonce] = useState(false);
  // TCK-1365 (P131.03) — rien ne lit `?invoice=` : l'équipe va à l'onglet des factures, le client à
  // sa page de paiements (`CustomerPayments`, qui ignore `tab`), où la pénalité est une somme due.
  const lienFacture =
    locataire ? mesPaiements.href : '/app/payments?tab=invoices';

  const remaining = useMemo(() => {
    if (!lease.early_termination_effective_date) return null;
    return daysFromTodayTo(lease.early_termination_effective_date);
  }, [lease.early_termination_effective_date]);

  if (lease.status !== 'terminating') return null;
  if (!lease.early_termination_effective_date) return null;

  const cancellationOpen = remaining !== null && remaining > 0;

  async function performCancel() {
    try {
      await cancel.mutateAsync();
      toast.add({
        title: t(vente ? 'sale.cancelled_toast_title' : 'cancelled_toast_title'),
        description: t(vente ? 'sale.cancelled_toast_body' : 'cancelled_toast_body'),
        type: 'success',
      });
    } catch (err) {
      toast.add({
        title: t(vente ? 'sale.cancel_failed_title' : 'cancel_failed_title'),
        description: messageErreur(err, t('error_generic')),
        type: 'error',
      });
    } finally {
      setConfirmingCancel(false);
    }
  }

  return (
    <section
      data-testid="early-termination-banner"
      className="rounded-lg border border-warning/30 bg-warning/10 p-4 text-warning"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-warning">
            {t(vente ? 'sale.banner_eyebrow' : 'banner_eyebrow')}
          </p>
          <h3 className="text-base font-semibold">
            {remaining !== null && remaining > 0
              ? t('banner_countdown', { days: remaining })
              : t('banner_due_today')}
          </h3>
          <p className="text-sm text-warning">
            {t('banner_effective', { date: fmt.date(lease.early_termination_effective_date) })}
          </p>
          {lease.early_termination_requested_by_party ? (
            <p className="text-sm text-warning">
              {t(`${vente ? 'sale.' : ''}banner_requested_by.${lease.early_termination_requested_by_party}`)}
            </p>
          ) : null}
        </div>

        {canCancel && cancellationOpen && (
          <div className="flex items-center gap-2">
            {confirmingCancel ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => setConfirmingCancel(false)}
                  disabled={cancel.isPending}
                >
                  {t('back')}
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  type="button"
                  onClick={() => {
                    void performCancel();
                  }}
                  disabled={cancel.isPending}
                >
                  {cancel.isPending ? t('submitting') : t(vente ? 'sale.confirm_cancel' : 'confirm_cancel')}
                </Button>
              </>
            ) : (
              <Button
                variant="outline"
                size="sm"
                type="button"
                onClick={() => setConfirmingCancel(true)}
              >
                {t(vente ? 'sale.banner_cancel_request' : 'banner_cancel_request')}
              </Button>
            )}
          </div>
        )}
      </div>

      <dl className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
        {typeof lease.early_termination_penalty_amount === 'number' && (
          <div className="rounded-md bg-card/60 p-3">
            <dt className="text-xs uppercase tracking-wide text-warning">
              {t('banner_penalty_label')}
            </dt>
            <dd className="mt-0.5 font-semibold">
              {fmt.nombre(lease.early_termination_penalty_amount)} {lease.currency}
            </dd>
            {/* P355.02 — l'indemnité abandonnée, ou le geste qui l'abandonne (`abilities.waive_exit_penalty`). */}
            {lease.early_termination_penalty_waived_at ? (
              <dd className="mt-0.5 text-xs">{t('penalty_waived', { date: fmt.date(lease.early_termination_penalty_waived_at) })}</dd>
            ) : lease.abilities?.waive_exit_penalty === true ? (
              <dd className="mt-2">
                <Button variant="outline" size="sm" type="button" onClick={() => setRenonce(true)}>
                  {t('waive.cta')}
                </Button>
              </dd>
            ) : null}
          </div>
        )}

        {lease.early_termination_invoice_id && (
          <div className="rounded-md bg-card/60 p-3">
            <dt className="text-xs uppercase tracking-wide text-warning">
              {t('banner_invoice_label')}
            </dt>
            <dd className="mt-0.5">
              <Link
                className="font-semibold text-warning underline underline-offset-2 hover:text-warning"
                href={lienFacture}
              >
                #{lease.early_termination_invoice_id}
              </Link>
            </dd>
          </div>
        )}

        {lease.early_termination_reason && (
          <div className="rounded-md bg-card/60 p-3">
            <dt className="text-xs uppercase tracking-wide text-warning">
              {t('banner_reason_label')}
            </dt>
            <dd className="mt-0.5 line-clamp-3">{lease.early_termination_reason}</dd>
          </div>
        )}
      </dl>
      {renonce ? <RenoncerALIndemnite lease={lease} onFermer={() => setRenonce(false)} /> : null}
    </section>
  );
}
