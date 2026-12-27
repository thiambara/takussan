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
import { EchecDeLecture } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { DestructiveBanner } from '@/components/ui/destructive-banner';
import { lireNombre } from '@/lib/clavier';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/ui/date-picker';
import { Textarea } from '@/components/ui/textarea';
import { WarningBanner } from '@/components/ui/warning-banner';
import { ApiError } from '@/lib/api';
import {
  useLeaseGuarantors,
  useRenewLease,
  type RenewLeasePayload,
} from '@/lib/queries/leases';
import type { Lease } from '@/types/lease';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { decalerAnnees, decalerJour, jourDeLApi } from '@/lib/jour-de-l-api';

interface LeaseRenewalDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly parent: Lease;
  readonly onRenewed?: (childId: number) => void;
}

type Step = 1 | 2 | 3;

type FormState = {
  start_date: string;
  end_date: string;
  monthly_rent: string;
  deposit_amount: string;
  late_fee_percent: string;
  late_fee_grace_days: string;
  terms: string;
};

// P212.05 — en jours calendaires : début = fin du parent + 1, comme `LeaseRenewalService`, et fin
// = début + 1 an. Calculés en heure locale puis relus par `toISOString()`, les deux défauts
// perdaient un jour aux changements d'heure hors de Dakar.
function defaultStartDate(parent: Lease): string {
  if (!parent.end_date) return jourDeLApi();
  return decalerJour(parent.end_date.slice(0, 10), 1);
}

// P372.03 (TCK-4072) — un bail sans date de fin se renouvelle sans date de fin : un an proposé d'office en faisait, sans le
// dire, un bail à durée fixe. Seule une location saisonnière exige une fin (TCK-4092).
function defaultEndDate(start: string, parent: Lease): string {
  if (!start || (!parent.end_date && parent.type !== 'seasonal_rent')) return '';
  return decalerAnnees(start.slice(0, 10), 1);
}

/** P133.04 (TCK-1381) — une valeur du parent en texte de champ, vide si elle manque. */
function texteOuVide(value: number | null | undefined): string {
  return value !== null && value !== undefined ? String(value) : '';
}

/** ADR-0135 — les champs sont des champs texte : « 150 000 » et « 2,5 » se lisent en nombre. */
function num(value: string, milliers = true): number | undefined {
  if (value === '') return undefined;
  const n = lireNombre(value, milliers);
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
}

/**
 * P302.02 (TCK-3554) — la saisie qui CHANGE les conditions du bail en cours, sinon `undefined` : vide, l'API
 * reprend le texte du parent ; identique, elle n'est pas renvoyée. Un `<textarea>` rend « \n » pour « \r\n » :
 * renvoyé tel quel, un texte inchangé passerait pour un terme signé renégocié, donc pour un avenant à signer.
 */
function conditionsChangees(saisie: string, parent: Lease): string | undefined {
  const normaliser = (texte: string) => texte.replace(/\r\n?/g, '\n').trim();
  const texte = normaliser(saisie);
  return texte === '' || texte === normaliser(parent.terms ?? '') ? undefined : saisie;
}

interface EcheanceEnCause {
  readonly reference: string;
  readonly echeance: string;
}

/** P339.05 (TCK-3957) — les échéances déjà réglées que rend le 409, `[]` si le corps n'en porte pas de lisible. */
function echeancesEnCause(err: ApiError): readonly EcheanceEnCause[] {
  const payments = (err.data as { payments?: unknown } | null)?.payments;
  if (!Array.isArray(payments)) return [];
  return payments.flatMap((p: { reference_number?: unknown; due_date?: unknown } | null) =>
    typeof p?.reference_number === 'string' && typeof p.due_date === 'string'
      ? [{ reference: p.reference_number, echeance: p.due_date }]
      : [],
  );
}

/**
 * TCK-089 — Wizard 3 étapes pour créer un avenant chaîné.
 *
 * Pré-remplit avec les valeurs du parent ; les champs modifiables sont
 * mis en surbrillance dans le récap (étape 3) lorsque la valeur diffère.
 * `tenant_id` / `property_id` ne sont pas exposés — l'API les rejette
 * avec 422 (`prohibited`) pour préserver l'intégrité de la chaîne.
 */
export function LeaseRenewalDialog({
  open,
  onOpenChange,
  parent,
  onRenewed,
}: LeaseRenewalDialogProps) {
  const t = useTranslations('lease.renewal');
  const tBail = useTranslations('lease');
  const tGarant = useTranslations('lease.guarantor');
  const fmt = useFormatteurs();
  const messageErreur = useMessageErreurApi();
  const renew = useRenewLease(parent.id);
  // P231.01 (TCK-2316) — le bail renouvelé naît sans garant (l'API le dit aussi, dans
  // `meta.guarantors_not_carried_over`) : le récapitulatif l'annonce avant la confirmation.
  // P269.09 (TCK-3281) — leur lecture en échec se dit aussi : le silence y vaudrait « aucun garant ».
  const lectureDesGarants = useLeaseGuarantors(parent.id);
  const garantsDuParent = lectureDesGarants.data?.data.length ?? 0;
  const [step, setStep] = useState<Step>(1);
  const [error, setError] = useState<string | null>(null);
  const [enCause, setEnCause] = useState<readonly EcheanceEnCause[]>([]);
  const initialStart = useMemo(() => defaultStartDate(parent), [parent]);
  const [form, setForm] = useState<FormState>({
    start_date: initialStart,
    end_date: defaultEndDate(initialStart, parent),
    monthly_rent: parent.monthly_rent !== null ? String(parent.monthly_rent) : '',
    deposit_amount: parent.deposit_amount !== null ? String(parent.deposit_amount) : '',
    late_fee_percent: texteOuVide(parent.late_fee_percent),
    late_fee_grace_days: texteOuVide(parent.late_fee_grace_days),
    terms: parent.terms ?? '',
  });

  const parentRent = parent.monthly_rent ?? 0;
  const newRent = num(form.monthly_rent) ?? parentRent;
  const deltaPercent =
    parentRent > 0 ? ((newRent - parentRent) / parentRent) * 100 : 0;
  const sign = deltaPercent > 0 ? '+' : deltaPercent < 0 ? '' : '±';

  const diffs = useMemo(
    () => ({
      start_date: form.start_date !== parent.start_date,
      end_date: form.end_date !== (parent.end_date ?? ''),
      monthly_rent: num(form.monthly_rent) !== parent.monthly_rent,
      deposit_amount: num(form.deposit_amount) !== parent.deposit_amount,
      // P133.04 (TCK-1381) — un champ vide n'est pas envoyé, et l'API reprend alors la valeur du
      // parent : seule une valeur saisie qui en diffère est une modification.
      late_fee_percent:
        num(form.late_fee_percent, false) !== undefined &&
        num(form.late_fee_percent, false) !== (parent.late_fee_percent ?? undefined),
      late_fee_grace_days:
        num(form.late_fee_grace_days) !== undefined &&
        num(form.late_fee_grace_days) !== (parent.late_fee_grace_days ?? undefined),
      terms: conditionsChangees(form.terms, parent) !== undefined,
    }),
    [form, parent],
  );

  function effacerLeRefus() {
    setError(null);
    setEnCause([]);
  }

  function reset() {
    setStep(1);
    effacerLeRefus();
    const start = defaultStartDate(parent);
    setForm({
      start_date: start,
      end_date: defaultEndDate(start, parent),
      monthly_rent: parent.monthly_rent !== null ? String(parent.monthly_rent) : '',
      deposit_amount: parent.deposit_amount !== null ? String(parent.deposit_amount) : '',
      late_fee_percent: texteOuVide(parent.late_fee_percent),
      late_fee_grace_days: texteOuVide(parent.late_fee_grace_days),
      terms: parent.terms ?? '',
    });
  }

  async function submit() {
    effacerLeRefus();
    const terms = conditionsChangees(form.terms, parent);
    const payload: RenewLeasePayload = {
      start_date: form.start_date,
      ...(form.end_date ? { end_date: form.end_date } : {}),
      ...(num(form.monthly_rent) !== undefined ? { monthly_rent: num(form.monthly_rent) } : {}),
      ...(num(form.deposit_amount) !== undefined
        ? { deposit_amount: num(form.deposit_amount) }
        : {}),
      ...(num(form.late_fee_percent, false) !== undefined
        ? { late_fee_percent: num(form.late_fee_percent, false) }
        : {}),
      ...(num(form.late_fee_grace_days) !== undefined
        ? { late_fee_grace_days: num(form.late_fee_grace_days) }
        : {}),
      ...(terms !== undefined ? { terms } : {}),
    };

    try {
      const response = await renew.mutateAsync(payload);
      onRenewed?.(response.data.id);
      onOpenChange(false);
      reset();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(messageErreur(err));
        // P339.05 — le seul refus qui porte sur la date : la saisie reste, on revient à l'écran qui la corrige.
        if (err.codeMetier === 'lease.renewal_overlaps_paid_schedule') {
          setEnCause(echeancesEnCause(err));
          setStep(1);
        }
      } else {
        setError(t('error_generic'));
      }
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
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('wizard_title')}</DialogTitle>
          <DialogDescription>{t('wizard_subtitle')}</DialogDescription>
        </DialogHeader>

        <ol className="mb-4 flex items-center gap-3 text-xs">
          {([1, 2, 3] as const).map((n) => (
            <li
              key={n}
              className={`flex items-center gap-2 rounded-full px-3 py-1 ${
                step === n
                  ? 'bg-foreground text-primary-foreground'
                  : step > n
                    ? 'bg-success/15 text-success'
                    : 'bg-muted text-muted-foreground'
              }`}
            >
              <span className="font-semibold">{n}</span>
              <span>{t(['step_period', 'step_terms', 'step_summary'][n - 1] as never)}</span>
            </li>
          ))}
        </ol>

        {error && (
          // Pas `ErrorState` : son message tient dans un `<p>`, où une liste n'a pas le droit d'être.
          <DestructiveBanner className="mb-3">
            <p className="font-medium">{error}</p>
            {enCause.length > 0 ? (
              <ul className="mt-2 list-disc pl-5">
                {enCause.map(({ reference, echeance }) => (
                  <li key={reference}>{t('echeance_en_cause', { reference, date: fmt.date(echeance) })}</li>
                ))}
              </ul>
            ) : null}
          </DestructiveBanner>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground" htmlFor="renew-start">{t('field_start_date')}</label>
                <DatePicker
                  id="renew-start"
                  value={form.start_date}
                  onValueChange={(value) => {
                    effacerLeRefus();
                    setForm((s) => ({
                      ...s,
                      start_date: value,
                      // Rien n'est proposé pour un bail sans fin : la date saisie à la main reste.
                      end_date: defaultEndDate(value, parent) || s.end_date,
                    }));
                  }}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground" htmlFor="renew-end">{t('field_end_date')}</label>
                <DatePicker
                  id="renew-end"
                  value={form.end_date}
                  onValueChange={(value) => setForm((s) => ({ ...s, end_date: value }))}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">{t('tenant_immutable')}</p>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground" htmlFor="renew-rent">{t('field_monthly_rent')}</label>
                <Input
                  id="renew-rent"
                  profil="montant"
                  placeholder={t('placeholder_monthly_rent')}
                  value={form.monthly_rent}
                  onChange={(e) => setForm((s) => ({ ...s, monthly_rent: e.target.value }))}
                />
                {parentRent > 0 && newRent !== parentRent && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t('rent_evolution', {
                      sign,
                      percent: deltaPercent.toFixed(1),
                      from: fmt.nombre(parentRent),
                      to: fmt.nombre(newRent),
                    })}
                  </p>
                )}
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground" htmlFor="renew-deposit">{t('field_deposit_amount')}</label>
                <Input
                  id="renew-deposit"
                  profil="montant"
                  placeholder={t('placeholder_deposit_amount')}
                  value={form.deposit_amount}
                  onChange={(e) => setForm((s) => ({ ...s, deposit_amount: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground" htmlFor="renew-late-pct">{t('field_late_fee_percent')}</label>
                <Input
                  id="renew-late-pct"
                  profil="decimal"
                  placeholder={t('placeholder_late_fee_percent')}
                  value={form.late_fee_percent}
                  onChange={(e) => setForm((s) => ({ ...s, late_fee_percent: e.target.value }))}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground" htmlFor="renew-grace">{t('field_late_fee_grace_days')}</label>
                <Input
                  id="renew-grace"
                  profil="entier"
                  placeholder={t('placeholder_late_fee_grace_days')}
                  value={form.late_fee_grace_days}
                  onChange={(e) =>
                    setForm((s) => ({ ...s, late_fee_grace_days: e.target.value }))
                  }
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground" htmlFor="renew-terms">{t('field_terms')}</label>
              <Textarea
                profil="texte-long"
                placeholder={t('placeholder_terms')}
                id="renew-terms"
                rows={3}
                value={form.terms}
                onChange={(e) => setForm((s) => ({ ...s, terms: e.target.value }))}
              />
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <EchecDeLecture lectures={[lectureDesGarants]} message={tGarant('lectureEchouee')} />
            {garantsDuParent > 0 && (
              <WarningBanner>
                {t('guarantors_not_carried_over', { count: garantsDuParent })}
              </WarningBanner>
            )}
            <RenewalDiffRow
              label={t('field_start_date')}
              from={parent.start_date}
              to={form.start_date}
              modified={diffs.start_date}
            />
            <RenewalDiffRow
              label={t('field_end_date')}
              from={parent.end_date ?? '—'}
              to={form.end_date || '—'}
              modified={diffs.end_date}
            />
            <RenewalDiffRow
              label={t('field_monthly_rent')}
              from={parent.monthly_rent !== null ? String(parent.monthly_rent) : '—'}
              to={form.monthly_rent || '—'}
              modified={diffs.monthly_rent}
            />
            <RenewalDiffRow
              label={t('field_deposit_amount')}
              from={parent.deposit_amount !== null ? String(parent.deposit_amount) : '—'}
              to={form.deposit_amount || '—'}
              modified={diffs.deposit_amount}
            />
            <RenewalDiffRow
              label={t('field_late_fee_percent')}
              from={texteOuVide(parent.late_fee_percent) || '—'}
              to={form.late_fee_percent || texteOuVide(parent.late_fee_percent) || '—'}
              modified={diffs.late_fee_percent}
            />
            <RenewalDiffRow
              label={t('field_late_fee_grace_days')}
              from={texteOuVide(parent.late_fee_grace_days) || '—'}
              to={form.late_fee_grace_days || texteOuVide(parent.late_fee_grace_days) || '—'}
              modified={diffs.late_fee_grace_days}
            />
            <RenewalDiffRow
              label={t('field_terms')}
              from={parent.terms || '—'}
              to={form.terms.trim() || parent.terms || '—'}
              modified={diffs.terms}
            />
            {/* Reprises telles quelles : ce dialogue ne les modifie pas, il les montre. */}
            {parent.special_conditions ? (
              <RenewalDiffRow label={tBail('specialConditions')} to={parent.special_conditions} modified={false} />
            ) : null}
          </div>
        )}

        <div className="mt-5 flex justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => (step === 1 ? onOpenChange(false) : setStep((step - 1) as Step))}
          >
            {step === 1 ? t('cancel') : t('back')}
          </Button>
          {step < 3 ? (
            <Button
              type="button"
              onClick={() => setStep((step + 1) as Step)}
              disabled={!form.start_date || (parent.type === 'seasonal_rent' && !form.end_date)}
            >
              {t('next')}
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => {
                void submit();
              }}
              disabled={renew.isPending || !form.start_date}
            >
              {renew.isPending ? t('submitting') : t('submit')}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RenewalDiffRow({
  label,
  from,
  to,
  modified,
}: {
  readonly label: string;
  /** La valeur du bail en cours ; absente, la ligne montre une valeur reprise, sans rien barrer. */
  readonly from?: string;
  readonly to: string;
  readonly modified: boolean;
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-3 rounded-md px-3 py-2 text-sm ${
        modified ? 'bg-warning/10' : 'bg-muted/50'
      }`}
    >
      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className="flex flex-1 items-baseline justify-end gap-2">
        {from !== undefined ? <span className="text-muted-foreground line-through">{from}</span> : null}
        <span className={`font-medium ${modified ? 'text-warning' : 'text-muted-foreground'}`}>{to}</span>
      </span>
    </div>
  );
}
