'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Wallet } from 'lucide-react';

import { StatusBadge } from '@/components/console';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { EmptyState } from '@/components/feedback';
import { QueryBoundary } from '@/components/shared/QueryBoundary';
import { Skeleton } from '@/components/ui/skeleton';
import { PropertyPagination } from '@/components/property-dashboard/PropertyPagination';
import { formatCurrency, formatDate } from '@/lib/format';
import { direLesMontants, montantsDe } from '@/lib/format/par-devise';
import { cn } from '@/lib/utils';
import {
  usePaymentsHistory,
  type PaymentHistoryEntity,
  type UsePaymentsHistoryParams,
} from '@/lib/queries/payments';
import type { Locale } from '@/i18n/config';
import type { PaymentHistoryRow } from '@/types/invoice';

import {
  PAYMENT_STATUS_TONE,
  type PaymentStatus,
} from './constants';
import { jourDeLApiOuRien } from '@/lib/jour-de-l-api';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';
import { PageAuDelaDeLaDerniere } from './PageAuDelaDeLaDerniere';
import { densiteDeLAdresse, estAuDelaDeLaDernierePage, pageDeLAdresse } from './pagination-de-l-adresse';

interface PaymentsHistoryTableProps {
  /**
   * TCK-2651 — le registre du BAILLEUR (page « Loyers ») : ses seules opérations
   * (`filter[landlord_id]`), le bien et le locataire NOMMÉS (`include=property,payer`) au lieu de
   * « Bail #63 », la recherche par locataire (`?search=`), et aucun identifiant technique (ni
   * `#id` en repli de référence).
   */
  readonly bailleur?: { readonly id: number };
}

export function PaymentsHistoryTable({ bailleur }: PaymentsHistoryTableProps = {}) {
  const locale = useLocale() as Locale;
  const t = useTranslations('payments.history');
  const tTable = useTranslations('payments.history.table');
  const tStatus = useTranslations('payments.status');
  const tMethods = useTranslations('payments.methods');
  const searchParams = useSearchParams();

  // TCK-2805 — la page et la densité que `PropertyPagination` écrit dans l'adresse.
  const page = pageDeLAdresse(searchParams);
  const parPage = densiteDeLAdresse(searchParams);
  const bailleurId = bailleur?.id;
  const params: UsePaymentsHistoryParams = useMemo(() => {
    const status = searchParams.get('status') ?? undefined;
    const entity_type = (searchParams.get('entity_type') as
      | PaymentHistoryEntity
      | null) ?? undefined;
    const entity_id_raw = searchParams.get('entity_id');
    const entity_id = entity_id_raw
      ? Number.parseInt(entity_id_raw, 10) || undefined
      : undefined;
    // TCK-2768 (q2) — une borne que l'API refuserait (un favori « 12/11/2026 ») est ignorée, pas relayée en 422.
    const date_from = jourDeLApiOuRien(searchParams.get('date_from'));
    const date_to = jourDeLApiOuRien(searchParams.get('date_to'));
    const duBailleur: Partial<UsePaymentsHistoryParams> = bailleurId !== undefined
      ? { landlord_id: bailleurId, include: ['property', 'payer'], search: searchParams.get('search') ?? undefined }
      : {};
    return {
      ...duBailleur,
      page,
      per_page: parPage,
      status: status || undefined,
      entity_type: entity_type || undefined,
      entity_id,
      date_from,
      date_to,
    };
  }, [page, parPage, searchParams, bailleurId]);

  useLecturesDuServeur();
  const query = usePaymentsHistory(params);
  useAttendreLesLectures();

  return (
    <QueryBoundary
      query={query}
      loadingFallback={[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-12 rounded-lg" />
      ))}
    >
      {(data) => {
        const rows = data.data ?? [];
        const totals = data.meta.totals;
        // TCK-3192 (P258.03) — un total par devise.
        const dire = (cle: 'amount' | 'paid_amount' | 'remaining_amount' | 'deposit_refunds_amount') =>
          totals ? direLesMontants(montantsDe(totals, cle, totals.currency), (n, devise) => formatCurrency(n, locale, { currency: devise ?? 'XOF' })) : '';

        // TCK-2805 — une page au-delà de la dernière n'est pas une liste vide.
        if (data.meta && estAuDelaDeLaDernierePage(rows.length, data.meta)) {
          return <PageAuDelaDeLaDerniere meta={data.meta} />;
        }
        if (rows.length === 0) {
          return (
            <EmptyState
              icon={<Wallet className="size-8" aria-hidden="true" />}
              title={t('empty_title')}
              description={t('empty_description')}
            />
          );
        }

        const reference = (row: PaymentHistoryRow) => row.reference_number ?? (bailleur ? '—' : `#${row.id}`);
        const montant = (value: number, row: PaymentHistoryRow) =>
          formatCurrency(value, locale, { currency: row.currency || 'XOF' });
        const acompte = (row: PaymentHistoryRow) =>
          row.remaining_amount > 0 && row.remaining_amount < row.amount
            ? tTable('paidAmount', { amount: montant(row.paid_amount, row) })
            : null;
        const statut = (row: PaymentHistoryRow) => {
          const status = (row.status ?? 'pending') as PaymentStatus;
          return <StatusBadge tone={PAYMENT_STATUS_TONE[status] ?? 'neutral'} label={tStatus(status)} />;
        };
        // « Bank Transfer » s'affichait en anglais : l'enum brut, capitalisé.
        const moyen = (row: PaymentHistoryRow) =>
          row.payment_method
            ? tMethods.has(row.payment_method)
              ? tMethods(row.payment_method)
              : row.payment_method.replace(/_/g, ' ')
            : '—';
        const entite = (row: PaymentHistoryRow, className?: string) => {
          // TCK-2651 — le bailleur lit le bien et le locataire, jamais « Bail #63 ».
          const nomme = [row.property?.title, row.payer?.name].filter(Boolean).join(' · ');
          const label = bailleur
            ? nomme || '—'
            : row.lease_id
            ? tTable('entityLease', { id: String(row.lease_id) })
            : row.booking_id
              ? tTable('entityBooking', { id: String(row.booking_id) })
              : '—';
          const href = row.lease_id
            ? `/app/leases/${row.lease_id}`
            : row.booking_id
              ? `/app/bookings/${row.booking_id}`
              : null;
          return href ? (
            <Link href={href} className={cn('underline-offset-2 hover:underline', className)}>
              {label}
            </Link>
          ) : (
            <span>{label}</span>
          );
        };

        const colonnes: DataTableColumn<PaymentHistoryRow>[] = [
          {
            id: 'reference',
            header: tTable('reference'),
            className: 'whitespace-nowrap',
            cell: (row) => (
              <span className="font-mono text-xs text-muted-foreground tabular-nums">{reference(row)}</span>
            ),
          },
          {
            id: 'source',
            header: tTable('source'),
            className: 'whitespace-nowrap',
            cell: (row) => <span className="text-xs">{tTable(`sources.${row.source}`)}</span>,
          },
          {
            id: 'date',
            header: tTable('date'),
            className: 'whitespace-nowrap',
            cell: (row) => <span className="text-xs">{row.date ? formatDate(row.date, locale) : '—'}</span>,
          },
          {
            id: 'amount',
            header: tTable('amount'),
            align: 'end',
            className: 'whitespace-nowrap',
            cell: (row) => (
              <>
                <span className="font-semibold">{montant(row.amount, row)}</span>
                {acompte(row) ? (
                  <span className="ml-1 text-xs font-normal text-muted-foreground">{acompte(row)}</span>
                ) : null}
              </>
            ),
          },
          {
            id: 'status',
            header: tTable('status'),
            className: 'whitespace-nowrap',
            cell: statut,
          },
          {
            id: 'method',
            header: tTable('method'),
            className: 'whitespace-nowrap',
            cell: (row) => <span className="text-xs">{moyen(row)}</span>,
          },
          {
            id: 'entity',
            header: bailleur ? tTable('propertyAndTenant') : tTable('entity'),
            className: 'whitespace-nowrap',
            cell: (row) => <span className="text-xs">{entite(row)}</span>,
          },
        ];

        return (
          <div className="space-y-4">
          {/* TCK-2331 (P08.07) — sous `md`, une carte par paiement : le lien vers le bail ou la
              réservation, en dernière colonne, ne s'atteignait qu'après un défilement horizontal. */}
          <DataTable
            caption={tTable('caption')}
            columns={colonnes}
            rows={rows}
            rowKey={(row) => `${row.source}-${row.id}`}
            carteMobile={(row) => (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-muted-foreground tabular-nums">
                      {reference(row)} · {tTable(`sources.${row.source}`)}
                    </p>
                    <p className="mt-1 text-base font-semibold text-foreground tabular-nums">
                      {montant(row.amount, row)}
                    </p>
                    {acompte(row) ? (
                      <p className="text-xs text-muted-foreground tabular-nums">{acompte(row)}</p>
                    ) : null}
                  </div>
                  {statut(row)}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {row.date ? formatDate(row.date, locale) : '—'} · {moyen(row)}
                </p>
                <p className="mt-2 text-sm">
                  {entite(row, 'inline-flex min-h-11 items-center font-medium text-primary')}
                </p>
              </>
            )}
          />

          {totals ? (
            <dl className="grid grid-cols-2 gap-3 rounded-xl bg-card p-3 text-xs text-muted-foreground tabular-nums lg:grid-cols-4">
              <div>
                <dt>{tTable('total')}</dt>
                <dd className="text-sm font-semibold text-foreground">
                  {dire('amount')}
                </dd>
              </div>
              <div>
                <dt>{tTable('paid')}</dt>
                <dd className="text-sm font-semibold text-foreground">
                  {dire('paid_amount')}
                  {totals.deposit_refunds_count ? (
                    <span className="block text-xs font-normal text-muted-foreground">
                      {tTable('depositRefunds', { amount: dire('deposit_refunds_amount') })}
                    </span>
                  ) : null}
                </dd>
              </div>
              <div>
                <dt>{tTable('remaining')}</dt>
                <dd className="text-sm font-semibold text-foreground">
                  {dire('remaining_amount')}
                </dd>
              </div>
              <div>
                <dt>{tTable('rows')}</dt>
                <dd className="text-sm font-semibold text-foreground">
                  {totals.count}
                  {data.meta.truncated ? (
                    <span className="ml-1 text-xs font-normal text-muted-foreground">
                      {tTable('cap', { limit: String(data.meta.limit) })}
                    </span>
                  ) : null}
                </dd>
              </div>
            </dl>
          ) : null}

          {data.meta ? <PropertyPagination meta={data.meta} /> : null}
          </div>
        );
      }}
    </QueryBoundary>
  );
}
