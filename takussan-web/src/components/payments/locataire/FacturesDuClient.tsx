'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { StatusBadge } from '@/components/console';
import { ErrorState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';
import { useMesPaiements } from '@/lib/navigation/mes-paiements';
import { useInvoices } from '@/lib/queries/payments';
import type { Invoice, InvoiceStatus } from '@/types/invoice';

import { INVOICE_STATUS_TONE } from '../constants';
import { InvoiceDetailDialog } from '@/components/dialogues-a-la-demande/InvoiceDetailDialog';
import { useFactureOuverte } from '../useFactureOuverte';

/**
 * TCK-3205 (P257.07, décision du porteur) — « Mes factures » du client : la liste, la fiche en lecture, et
 * « Payer en ligne » dans la fiche, que l'API accorde au seul client facturé (`abilities.pay`). La fiche est
 * celle de la console : ses gestes de gestion ne s'y montrent pas, l'API ne les accorde pas au client.
 *
 * Les seules factures ÉMISES : ni brouillon de l'agence, ni avoir (`void`), qui se lit sur la facture qu'il
 * annule. Sans facture, la section n'existe pas : la plupart des locataires n'en reçoivent aucune.
 */
const STATUTS_EMIS: readonly InvoiceStatus[] = ['sent', 'overdue', 'paid', 'cancelled'];
const PAR_PAGE = 10;

export function FacturesDuClient() {
  const t = useTranslations('payments.locataire.factures');
  const tTable = useTranslations('payments.invoices.table');
  const tStatut = useTranslations('payments.invoiceStatus');
  const tCustomer = useTranslations('payments.customer');
  const tCommon = useTranslations('common');
  const f = useFormatteurs();
  const [page, setPage] = useState(1);
  const { factureOuverte: ouverte, ouvrir: setOuverte, fermer } = useFactureOuverte();
  const { aPart } = useMesPaiements();
  useLecturesDuServeur();
  const factures = useInvoices({ ...(aPart ? { as_customer: true } : {}), status: STATUTS_EMIS, page, per_page: PAR_PAGE });
  useAttendreLesLectures();

  const lignes = factures.data?.data ?? [];
  const dernierePage = factures.data?.meta?.last_page ?? 1;
  if (!factures.isLoading && !factures.isError && lignes.length === 0 && page === 1) return null;

  const reference = (facture: Invoice) => facture.reference_number ?? '—';

  return (
    <section aria-labelledby="factures-du-client" data-slot="factures-du-client">
      <h2 id="factures-du-client" className="mb-3 font-display text-lg font-semibold tracking-titre text-foreground">
        {t('titre')}
      </h2>
      {factures.isLoading ? (
        <Skeleton className="h-24 rounded-xl" />
      ) : factures.isError ? (
        <ErrorState message={t('erreur')} onRetry={() => void factures.refetch()} retryLabel={tCommon('actions.retry')} />
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {lignes.map((facture) => (
            <li key={facture.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-corps font-semibold text-foreground">{reference(facture)}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-ui text-encre-douce">
                  <StatusBadge tone={INVOICE_STATUS_TONE[facture.status] ?? 'neutral'} label={tStatut(facture.status)} />
                  {facture.due_date ? t('echeanceLe', { date: f.date(facture.due_date) }) : null}
                </p>
              </div>
              <p className="flex-none font-semibold tabular-nums text-foreground">{f.montant(facture.total_amount, facture.currency ?? 'XOF')}</p>
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full sm:h-9 sm:w-auto"
                onClick={() => setOuverte(facture.id)}
                aria-label={tTable('openLabel', { reference: reference(facture) })}
              >
                {tTable('open')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {dernierePage > 1 ? (
        <div className="mt-3 flex items-center justify-between gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}>
            {tCustomer('previous')}
          </Button>
          <span className="text-xs text-muted-foreground tabular-nums">{tCustomer('pageOf', { page: String(page), total: String(dernierePage) })}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => setPage((p) => Math.min(dernierePage, p + 1))} disabled={page >= dernierePage}>
            {tCustomer('next')}
          </Button>
        </div>
      ) : null}
      <InvoiceDetailDialog invoiceId={ouverte} onClose={fermer} description={t('description')} sansIdentifiants />
    </section>
  );
}
