'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { formatCurrency, formatDate } from '@/lib/format';
import { useDepositRefundState } from '@/lib/queries/leases';
import type { Locale } from '@/i18n/config';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';
import type { Lease } from '@/types/lease';
import { DepositRefundModal } from '@/components/dialogues-a-la-demande/DepositRefundModal';

interface DepositRefundBannerProps {
  readonly lease: Pick<Lease, 'id' | 'status' | 'deposit_amount' | 'currency'> & Partial<Pick<Lease, 'type' | 'sale_settlement'>>;
  /** When true, renders the action button (only for users with refund capability). */
  readonly canRefund: boolean;
  /** TCK-2645 — « Restituer la caution » de la feuille « Gestes » ouvre la même restitution (contrôlée). */
  readonly ouvert?: boolean;
  readonly onOuvertChange?: (ouvert: boolean) => void;
}

/**
 * TCK-088 — Bandeau "Caution" affiché sur la fiche bail terminée/expirée.
 *
 * Trois états visuels :
 *  - none    → orange    (caution intacte, à rembourser)
 *  - partial → ambre     (déjà partiellement rembourée, retenue documentée)
 *  - full    → vert      (intégralement remboursée, lecture seule)
 *
 * On masque entièrement le bandeau pour les baux en cours — c'est dans la
 * carte "Caution" du grid principal qu'on lit le montant initial.
 */
export function DepositRefundBanner({ lease, canRefund, ouvert, onOuvertChange }: DepositRefundBannerProps) {
  const locale = useLocale() as Locale;
  const t = useTranslations('lease.deposit');
  const [ouvertSeul, setOuvertSeul] = useState(false);
  const open = ouvert ?? ouvertSeul;
  const setOpen = onOuvertChange ?? setOuvertSeul;

  const eligible = lease.status === 'terminated' || lease.status === 'expired';
  // TCK-4061 (P361.03) — une vente annulée rend à l'acheteur tout ce qu'il a versé ; rien versé, rien à dire.
  const vente = lease.type === 'sale';
  const hasDeposit = vente ? (lease.sale_settlement?.received ?? 0) > 0 : (lease.deposit_amount ?? 0) > 0;
  useLecturesDuServeur();
  const { data } = useDepositRefundState(eligible && hasDeposit ? lease.id : null);
  useAttendreLesLectures();

  if (!eligible || !hasDeposit) return null;

  const state = data?.data;
  const status = state?.state ?? 'none';

  const palette =
    status === 'full'
      ? 'border-success/30 bg-success/10 text-success'
      : status === 'partial'
        ? 'border-warning/30 bg-warning/10 text-warning'
        : 'border-warning/30 bg-warning/10 text-warning';

  // P355.03 — enregistrée n'est pas versée : « remboursée » attend le versement.
  const enregistree = state?.payout_pending === true && status !== 'none';
  const label = enregistree ? t('banner.recorded_title') : t(vente ? `vente.${status}_title` : `banner.${status}_title`);

  return (
    <>
      <section
        data-testid="deposit-refund-banner"
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm ${palette}`}
      >
        <div className="space-y-1">
          <p className="font-semibold">{label}</p>
          {state && status !== 'none' && (
            <p className="text-xs">
              {t(enregistree ? 'banner.recorded_summary' : 'banner.refunded_summary', {
                refunded: formatCurrency(state.deposit_refunded_amount, locale),
                total: formatCurrency(state.deposit_amount, locale),
                date: state.deposit_refunded_at
                  ? formatDate(state.deposit_refunded_at, locale)
                  : '—',
              })}
            </p>
          )}
          {/* P351.02 (ADR-0159, point 4) — chez le bailleur, l'agence ne la rend pas. */}
          {state?.held_by_landlord && state.deposit_remaining > 0 && (
            <p className="text-xs">{t(canRefund ? 'banner.held_by_you' : 'banner.held_by_landlord')}</p>
          )}
          {state?.deposit_refund_reason && status === 'partial' && (
            <p className="text-xs italic">
              {t('banner.reason_prefix')}: {state.deposit_refund_reason}
            </p>
          )}
        </div>
        {/* VERIF-594 passe 4 (P4-2) — le bouton suit ce qui reste à rendre, jamais l'état : une
            restitution partielle retient le reste et solde la caution. Il ne revient que si la
            restitution est refusée ou échoue, ou si l'agence annule la facture de retenue. */}
        {canRefund && state && state.deposit_remaining > 0 && (
          <Button type="button" size="sm" onClick={() => setOpen(true)}>
            {status === 'partial' ? t('banner.continue_cta') : t(vente ? 'vente.cta' : 'banner.cta')}
          </Button>
        )}
      </section>
      {state && (
        <DepositRefundModal
          open={open}
          onOpenChange={setOpen}
          leaseId={lease.id}
          depositRemaining={state.deposit_remaining}
          currency={lease.currency ?? 'XOF'}
          vente={vente}
        />
      )}
    </>
  );
}
