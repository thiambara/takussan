'use client';

import { useId, useState } from 'react';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';

import { StatusBadge } from '@/components/console';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EchecDeLecture } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Label } from '@/components/ui/label';
import { BoutonTelechargement } from '@/components/documents/BoutonTelechargement';

import { formatCurrency, formatDate } from '@/lib/format';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { jourDeLApi } from '@/lib/jour-de-l-api';
import {
  useInvoice,
  useInvoiceCancel,
  useInvoiceMarkPaid,
  useInvoiceReopen,
  useInvoiceSend,
} from '@/lib/queries/payments';
import type { Locale } from '@/i18n/config';
import type { InvoiceStatus } from '@/types/invoice';

import { INVOICE_STATUS_TONE } from './constants';
import { EncaissementEnTrop } from './EncaissementEnTrop';
import { gestesDeLaFacture } from './gestes-de-la-facture';
import { GesteMotive } from './GesteMotive';
import { PayOnlineButton } from './PayOnlineButton';
import { RemboursementDeLaFacture } from './RemboursementDeLaFacture';
import { useAgencyInvoiceDefaults } from '@/hooks/useAgencyInvoiceDefaults';
import { usePaymentProviders } from '@/hooks/usePaymentProviders';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';

// TCK-1041 — zod et react-hook-form ne sont chargés qu'à l'ouverture de la feuille.
const SaisirUnReglement = dynamic(() => import('./SaisirUnReglement').then((m) => m.SaisirUnReglement));

interface InvoiceDetailDialogProps {
  readonly invoiceId: number | null;
  readonly onClose: () => void;
  /**
   * TCK-2651 — le bailleur (page « Loyers ») : aucun identifiant technique, ni `#id` en repli de
   * référence (facture, avoir), ni le client désigné par « #42 ».
   */
  readonly sansIdentifiants?: boolean;
  /** Le sous-titre de la fiche ; par défaut, celui de qui gère la facture (« Statut et transitions »). */
  readonly description?: string;
}

/**
 * P283.07 (TCK-3485) — un brouillon garde le taux saisi (ADR-0039 § 7), même si celui de l'agence a changé
 * depuis. Monté pour qui peut l'émettre seul : l'écart se dit avant l'envoi, et ne bloque rien.
 */
function EcartDeTva({ taux, agence }: { readonly taux: number | null; readonly agence: number | null }) {
  const t = useTranslations('payments.invoiceDetail');
  const { nombre } = useFormatteurs();
  const reglages = useAgencyInvoiceDefaults(agence);
  // Un taux absent vaut 0 %, sur la facture comme à l'agence.
  const deLaFacture = taux ?? 0;
  const deLAgence = reglages.taxRate ?? 0;
  // Réglages non lus : rien tant que la réponse vient, l'échec s'il a eu lieu ; jamais « aucun écart ».
  if (reglages.aLire) return <EchecDeLecture lectures={[reglages.lecture]} />;
  if (!reglages.ready || deLaFacture === deLAgence) return null;
  return <p className="text-sm text-foreground">{t('ecartDeTva', { facture: nombre(deLaFacture), agence: nombre(deLAgence) })}</p>;
}

/**
 * P299.08 (TCK-3625) — l'échéance d'un brouillon est passée : l'API refuse l'envoi tel quel
 * (`invoice.due_date_passed`), la facture serait relancée le lendemain. La nouvelle part avec l'envoi.
 */
function NouvelleEcheance({ passee, valeur, onChange }: { readonly passee: string; readonly valeur: string; readonly onChange: (jour: string) => void }) {
  const t = useTranslations('payments.invoiceDetail');
  const locale = useLocale() as Locale;
  const id = useId();
  return (
    <div className="space-y-2">
      <p id={`${id}-raison`} className="text-sm text-foreground">{t('echeancePassee', { date: formatDate(passee, locale) })}</p>
      <Label htmlFor={id}>{t('nouvelleEcheance')}</Label>
      <DatePicker id={id} value={valeur} min={jourDeLApi()} onValueChange={onChange} aria-describedby={`${id}-raison`} />
    </div>
  );
}

export function InvoiceDetailDialog({ invoiceId, onClose, sansIdentifiants = false, description }: InvoiceDetailDialogProps) {
  const locale = useLocale() as Locale;
  const t = useTranslations('payments.invoiceDetail');
  const tStatus = useTranslations('payments.invoiceStatus');
  const messageErreur = useMessageErreurApi();
  const { data, isLoading, isError, error } = useInvoice(invoiceId);
  const send = useInvoiceSend(invoiceId ?? 0);
  const markPaid = useInvoiceMarkPaid(invoiceId ?? 0);
  const reopen = useInvoiceReopen(invoiceId ?? 0);
  const cancel = useInvoiceCancel(invoiceId ?? 0);

  const [actionError, setActionError] = useState<string | null>(null);
  // Le dialogue reste monté d'une facture à l'autre : la date choisie ne vaut que pour la sienne.
  const [saisie, setSaisie] = useState<{ readonly facture: number | null; readonly jour: string } | null>(null);
  // P349.05 — la feuille ouverte par-dessus la fiche : rien ne part avant sa validation.
  const [feuille, setFeuille] = useState<{ readonly facture: number | null; readonly geste: 'marquerPayee' | 'remettreAPayer' } | null>(null);
  const nouvelleEcheance = saisie !== null && saisie.facture === invoiceId ? saisie.jour : '';
  const handleAction = async (fn: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await fn();
    } catch (e) {
      setActionError(messageErreur(e, t('actionFailed')));
    }
  };

  const invoice = data?.data;
  // TCK-594 (ADR-0039 §5) — un avoir se lit comme tel, et l'avoir se lit sur la facture qu'il annule.
  const isCreditNote = invoice?.kind === 'credit_note';
  const status = (invoice?.status ?? 'draft') as InvoiceStatus;
  // TCK-3011 (ADR-0139) — les gestes suivent `abilities` (policy ET état), jamais le statut : le client
  // voyait les gestes de gestion (403), et « Payer en ligne » s'offrait sur un brouillon (409).
  const gestes = gestesDeLaFacture(invoice);
  const echeancePassee =
    gestes.envoyer && !isCreditNote && invoice?.due_date && invoice.due_date < jourDeLApi() ? invoice.due_date : null;
  // TCK-3205 — le payeur seul : l'API refuse les fournisseurs à qui n'ouvre pas ce paiement.
  const { providers } = usePaymentProviders('invoices', gestes.payerEnLigne ? invoiceId : null);

  return (
    <Dialog open={invoiceId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {t(isCreditNote ? 'creditNoteTitle' : 'title', {
              reference: invoice?.reference_number ?? (sansIdentifiants ? '—' : `#${invoiceId}`),
            })}
          </DialogTitle>
          <DialogDescription>{description ?? t('description')}</DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="h-24 animate-pulse rounded-xl bg-card" />
        ) : isError ? (
          <p className="rounded-xl bg-card p-4 text-sm text-destructive">
            {messageErreur(error, t('notFound'))}
          </p>
        ) : invoice ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <StatusBadge tone={INVOICE_STATUS_TONE[status] ?? 'neutral'} label={tStatus(status)} />
              <span className="text-xs text-muted-foreground">
                {t('issuedOn', {
                  date: invoice.issue_date ? formatDate(invoice.issue_date, locale) : '—',
                })}
              </span>
            </div>

            {invoice.paid_at ? (
              <p className="text-sm text-foreground">
                {t('payeeLe', { date: formatDate(invoice.paid_at, locale), moyen: invoice.paid_online_by ?? 'aucun' })}
              </p>
            ) : null}

            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              {sansIdentifiants ? null : (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t('customer')}</dt>
                  <dd className="mt-0.5 text-foreground">#{invoice.customer_id}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t('dueDate')}</dt>
                <dd className="mt-0.5 text-foreground">
                  {invoice.due_date ? formatDate(invoice.due_date, locale) : t('noDueDate')}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t('subtotal')}</dt>
                <dd className="mt-0.5 text-foreground">
                  {formatCurrency(invoice.subtotal, locale, {
                    currency: invoice.currency || 'XOF',
                  })}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t('total')}</dt>
                <dd className="mt-0.5 font-semibold text-foreground">
                  {formatCurrency(invoice.total_amount, locale, {
                    currency: invoice.currency || 'XOF',
                  })}
                </dd>
              </div>
              {invoice.tax_rate ? (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t('tax')}</dt>
                  <dd className="mt-0.5 text-foreground">
                    {t('taxValue', {
                      // String() délibéré : ICU formaterait 1.5 en « 1,5 » sous fr, là où le JSX
                      // d'origine rendait le nombre brut. Aucun rendu ne doit changer (TCK-292).
                      rate: String(invoice.tax_rate),
                      amount: formatCurrency(invoice.tax_amount ?? 0, locale, {
                        currency: invoice.currency || 'XOF',
                      }),
                    })}
                  </dd>
                </div>
              ) : null}
            </dl>

            {invoice.credited_invoice_id ? (
              <p className="text-sm text-muted-foreground">
                {t('credits', { id: invoice.credited_invoice_id })}
              </p>
            ) : null}

            {invoice.credit_notes && invoice.credit_notes.length > 0 ? (
              <section aria-labelledby="invoice-credit-notes" className="rounded-xl border border-border bg-card p-3">
                <h3 id="invoice-credit-notes" className="text-xs uppercase tracking-wide text-muted-foreground">
                  {t('creditNotes')}
                </h3>
                <ul className="mt-2 space-y-1 text-sm">
                  {invoice.credit_notes.map((note) => (
                    <li key={note.id} className="flex justify-between gap-3">
                      <span>{note.reference_number ?? (sansIdentifiants ? '—' : `#${note.id}`)}</span>
                      <span className="tabular-nums">
                        {formatCurrency(note.total_amount, locale, { currency: note.currency || 'XOF' })}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {invoice.notes ? (
              <p className="whitespace-pre-line rounded-lg bg-card p-3 text-sm text-foreground">
                {invoice.notes}
              </p>
            ) : null}

            {invoice.duplicate_refund_pending && invoiceId ? (
              <EncaissementEnTrop
                invoiceId={invoiceId}
                peutConstater={gestes.constaterLeDoublonRendu}
                parTakussan={invoice.duplicate_refund_by_platform === true && !sansIdentifiants}
                reste={invoice.duplicate_refund_amount != null ? formatCurrency(invoice.duplicate_refund_amount, locale, { currency: invoice.currency || 'XOF' }) : null}
                agir={handleAction}
              />
            ) : null}

            {invoice.refund && invoiceId ? (
              <RemboursementDeLaFacture
                invoiceId={invoiceId}
                remboursement={invoice.refund}
                devise={invoice.currency || 'XOF'}
                peutEmettreUnAvoir={gestes.emettreUnAvoir}
                agir={handleAction}
              />
            ) : null}

            {gestes.envoyer && !isCreditNote ? <EcartDeTva taux={invoice.tax_rate} agence={invoice.agency_id} /> : null}

            {echeancePassee ? (
              <NouvelleEcheance passee={echeancePassee} valeur={nouvelleEcheance} onChange={(jour) => setSaisie({ facture: invoiceId, jour })} />
            ) : null}

            {actionError ? (
              <p role="alert" className="text-sm text-destructive">
                {actionError}
              </p>
            ) : null}

            <div className="flex flex-wrap justify-end gap-2">
              {gestes.envoyer ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={send.isPending || (echeancePassee !== null && nouvelleEcheance === '')}
                  onClick={() => void handleAction(() => send.mutateAsync(echeancePassee ? { due_date: nouvelleEcheance } : undefined))}
                >
                  {send.isPending ? t('sending') : t('send')}
                </Button>
              ) : null}
              {gestes.marquerPayee ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setFeuille({ facture: invoiceId, geste: 'marquerPayee' })}
                >
                  {t('markPaid')}
                </Button>
              ) : null}
              {gestes.remettreAPayer ? (
                <Button type="button" variant="outline" onClick={() => setFeuille({ facture: invoiceId, geste: 'remettreAPayer' })}>
                  {t('remettreAPayer.action')}
                </Button>
              ) : null}
              {gestes.annuler ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={cancel.isPending}
                  onClick={() => void handleAction(() => cancel.mutateAsync())}
                >
                  {cancel.isPending ? t('working') : t('cancelInvoice')}
                </Button>
              ) : null}
              {gestes.payerEnLigne && invoiceId ? (
                <PayOnlineButton
                  paymentType="invoices"
                  paymentId={invoiceId}
                  currency={invoice.currency || 'XOF'}
                  availableProviders={providers}
                />
              ) : null}
              {/* TCK-837 (P26.04) — la route PDF passe par la même règle que ce détail (`InvoicePolicy::view`). */}
              <BoutonTelechargement
                chemin={`/api/invoices/${invoice.id}/pdf`}
                nomFichier={`${isCreditNote ? 'avoir' : 'facture'}-${invoice.reference_number ?? invoice.id}.pdf`}
              >
                {t(isCreditNote ? 'creditNotePdf' : 'invoicePdf')}
              </BoutonTelechargement>
              <Button variant="ghost" type="button" onClick={onClose}>
                {t('close')}
              </Button>
            </div>

            {feuille?.facture === invoiceId && feuille.geste === 'marquerPayee' ? (
              <SaisirUnReglement
                titre={t('markPaid')}
                effet={t(status === 'draft' ? 'reglement.effetBrouillon' : 'reglement.effet')}
                montant={formatCurrency(invoice.total_amount, locale, { currency: invoice.currency || 'XOF' })}
                confirmer={t('reglement.confirmer')}
                valider={async (reglement) => {
                  await markPaid.mutateAsync(reglement);
                  setFeuille(null);
                }}
                onFermer={() => setFeuille(null)}
              />
            ) : null}
            {feuille?.facture === invoiceId && feuille.geste === 'remettreAPayer' ? (
              <GesteMotive
                titre={t('remettreAPayer.action')}
                effet={t('remettreAPayer.effet', { reference: invoice.reference_number ?? '—' })}
                confirmer={t('remettreAPayer.action')}
                fait={t('remettreAPayer.fait')}
                echec={t('actionFailed')}
                enCours={reopen.isPending}
                valider={(reason) => reopen.mutateAsync({ reason })}
                onFermer={() => setFeuille(null)}
              />
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
