'use client';

import { useLocale, useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import type { Locale } from '@/i18n/config';
import { formatCurrency, formatDate } from '@/lib/format';
import { useInvoiceCreditNote } from '@/lib/queries/payments';
import type { Invoice } from '@/types/invoice';

/**
 * TCK-3746 (P320.04) — ce que le fournisseur a rendu du règlement, avec sa date : la facture reste payée.
 * TCK-3748 — l'avoir se propose ici à qui peut l'émettre, et ne s'émet jamais de lui-même.
 */
export function RemboursementDeLaFacture({
  invoiceId,
  remboursement,
  devise,
  peutEmettreUnAvoir,
  agir,
}: {
  readonly invoiceId: number;
  readonly remboursement: NonNullable<Invoice['refund']>;
  readonly devise: string;
  readonly peutEmettreUnAvoir: boolean;
  /** L'exécution de la fiche, qui montre l'échec avec les siens. */
  readonly agir: (geste: () => Promise<unknown>) => Promise<void>;
}) {
  const t = useTranslations('payments.invoiceDetail');
  const locale = useLocale() as Locale;
  const avoir = useInvoiceCreditNote(invoiceId);
  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-3 text-sm text-foreground" data-testid="remboursement-de-la-facture">
      <p>
        {t('rembourseeLe', {
          montant: formatCurrency(remboursement.amount, locale, { currency: devise }),
          date: formatDate(remboursement.at, locale),
        })}
      </p>
      {peutEmettreUnAvoir ? (
        <>
          <p className="text-muted-foreground">{t('avoirPropose')}</p>
          <Button type="button" variant="outline" disabled={avoir.isPending} onClick={() => void agir(() => avoir.mutateAsync())}>
            {avoir.isPending ? t('working') : t('emettreUnAvoir')}
          </Button>
        </>
      ) : null}
    </div>
  );
}
