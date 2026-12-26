'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ErrorState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Textarea } from '@/components/ui/textarea';

import { useRequestEarlyTermination } from '@/lib/queries/leases';
import type { Lease } from '@/types/lease';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { decalerJour, jourDeLApi } from '@/lib/jour-de-l-api';

interface EarlyTerminationDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly lease: Lease;
  readonly onSubmitted?: () => void;
}

const DEFAULT_NOTICE_DAYS = 30;
// P98.05 — repli seul : le détail du bail rend `early_termination_penalty_months`, le nombre
// de mois que la résiliation exécutera (figé sur le bail, sinon le réglage de l'agence ou global).
const DEFAULT_PENALTY_MONTHS = 2;

// P212.06 — le préavis se compte en jours calendaires depuis le jour de l'API (UTC), comme
// `EarlyTerminationService` (`now()->startOfDay()->addDays($notice)`). Ajoutés en heure locale
// puis relus en UTC, ils perdaient un jour quand un changement d'heure tombait dans l'intervalle.
function todayPlusDays(days: number): string {
  return decalerJour(jourDeLApi(), days);
}

function diffInDays(startISO: string, endISO: string): number {
  const start = new Date(startISO);
  const end = new Date(endISO);
  const ms = end.getTime() - start.getTime();
  return Math.max(0, Math.ceil(ms / 86_400_000));
}

/**
 * TCK-090 — Modale "Résiliation anticipée" : motif + date effective +
 * estimation live de la pénalité (calque côté client de la formule
 * backend pour donner un feedback instantané ; la valeur authoritative
 * est celle persistée par `EarlyTerminationService::computePenalty`).
 *
 * Pas de wizard multi-step ici — la décision d'utilisation est plus
 * "destructive secondaire" que "création", et l'utilisateur doit voir
 * tous les champs sur la même page pour évaluer son geste.
 */
export function EarlyTerminationDialog({
  open,
  onOpenChange,
  lease,
  onSubmitted,
}: EarlyTerminationDialogProps) {
  const t = useTranslations('lease.early_termination');
  // TCK-3780 (P326.06, ADR-0151) — une vente s'« annule » : ni bail, ni indemnité, ni fin contractuelle.
  const vente = lease.type === 'sale';
  const fmt = useFormatteurs();
  const messageErreur = useMessageErreurApi();
  const noticeDays = lease.notice_period_days ?? DEFAULT_NOTICE_DAYS;
  const penaltyMonths = lease.early_termination_penalty_months ?? DEFAULT_PENALTY_MONTHS;
  // TCK-3863 — un bail sans date de fin n'a pas d'indemnité : l'API le dit, le dialogue aussi.
  const sansIndemnite = !vente && lease.early_termination_penalty_applies === false;
  const minDate = useMemo(() => todayPlusDays(noticeDays), [noticeDays]);

  const [effectiveDate, setEffectiveDate] = useState(minDate);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const request = useRequestEarlyTermination(lease.id);

  // Live estimation — same shape as the backend formula, capped against
  // remaining months. Backend remains authoritative.
  const estimate = useMemo(() => {
    if (vente || !lease.end_date || !effectiveDate) return null;
    const monthly = lease.monthly_rent ?? 0;
    if (monthly <= 0) return { months: 0, amount: 0 };

    const days = diffInDays(effectiveDate, lease.end_date);
    if (days <= 0) return { months: 0, amount: 0 };

    const remainingMonths = Math.ceil(days / 30);
    const billable = Math.min(penaltyMonths, remainingMonths);
    return { months: billable, amount: monthly * billable };
  }, [vente, effectiveDate, lease.end_date, lease.monthly_rent, penaltyMonths]);

  const noticeViolated = effectiveDate && effectiveDate < minDate;

  function reset() {
    setEffectiveDate(minDate);
    setReason('');
    setError(null);
  }

  async function submit() {
    setError(null);
    try {
      await request.mutateAsync({
        effective_date: effectiveDate,
        ...(reason.trim() !== '' ? { reason: reason.trim() } : {}),
      });
      onSubmitted?.();
      onOpenChange(false);
      reset();
    } catch (err) {
      setError(messageErreur(err, t('error_generic')));
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t(vente ? 'sale.dialog_title' : 'dialog_title')}</DialogTitle>
          <DialogDescription>{t(vente ? 'sale.dialog_subtitle' : sansIndemnite ? 'dialog_subtitle_no_penalty' : 'dialog_subtitle')}</DialogDescription>
        </DialogHeader>

        {error && <ErrorState className="mb-3" message={error} />}

        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground" htmlFor="et-effective">
              {t(vente ? 'sale.field_effective_date' : 'field_effective_date')}
            </label>
            <DatePicker
              id="et-effective"
              min={minDate}
              value={effectiveDate}
              onValueChange={setEffectiveDate}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              {t(vente ? 'sale.notice_hint' : 'notice_hint', { days: noticeDays, min: minDate })}
            </p>
            {noticeViolated && (
              <p className="mt-1 text-xs text-destructive">{t(vente ? 'sale.notice_too_short' : 'notice_too_short')}</p>
            )}
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground" htmlFor="et-reason">
              {t('field_reason')}
            </label>
            <Textarea
              profil="texte-long"
              id="et-reason"
              rows={3}
              placeholder={t(vente ? 'sale.field_reason_placeholder' : 'field_reason_placeholder')}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>

          {sansIndemnite ? (
            <p data-testid="no-penalty" className="rounded-md border border-border bg-muted/40 p-3 text-sm">
              {t('no_penalty_open_ended')}
            </p>
          ) : null}

          {estimate !== null && (
            <div
              data-testid="penalty-estimate"
              className="rounded-md border border-warning/30 bg-warning/10 p-3 text-sm"
            >
              <div className="font-medium text-warning">{t('estimate_title')}</div>
              <p className="mt-1 text-warning">
                {estimate.months > 0
                  ? t('estimate_breakdown', {
                      months: estimate.months,
                      amount: fmt.nombre(estimate.amount),
                      currency: lease.currency,
                    })
                  : t('estimate_zero')}
              </p>
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-between gap-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            {t(vente ? 'sale.cancel' : 'cancel')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              void submit();
            }}
            disabled={request.isPending || Boolean(noticeViolated) || !effectiveDate}
          >
            {request.isPending ? t('submitting') : t(vente ? 'sale.submit' : 'submit')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
