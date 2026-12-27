'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import type { Locale } from '@/i18n/config';
import { formatCurrency } from '@/lib/format';
import { useMarkBookingDuplicateRefunded } from '@/lib/queries/bookings';
import type { BookingPayment } from '@/types/booking';

/**
 * TCK-3742 (P320.02) — un paiement en ligne reçu sur une réservation déjà fermée. « Doublon remboursé »
 * CONSTATE que l'agence l'a rendu, hors de la plateforme : le geste n'envoie aucune somme.
 */
export function DoublonARendre({ bookingId, paiement, locale }: { readonly bookingId: number; readonly paiement: BookingPayment; readonly locale: Locale }) {
  const t = useTranslations('bookings.detail.refund');
  const messageErreur = useMessageErreurApi();
  const constater = useMarkBookingDuplicateRefunded(bookingId);
  const [echec, setEchec] = useState<string | null>(null);

  const onClick = async () => {
    setEchec(null);
    try {
      await constater.mutateAsync({ paymentId: paiement.id });
    } catch (e) {
      setEchec(messageErreur(e, t('doublonEchec')));
    }
  };

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span className="font-medium tabular-nums text-foreground">{formatCurrency(paiement.duplicate_refund_amount ?? paiement.amount, locale, { currency: paiement.currency })}</span>
      <Button type="button" variant="outline" className="h-10 sm:h-8" disabled={constater.isPending} onClick={() => void onClick()}>
        {constater.isPending ? t('submitting') : t('doublonAction')}
      </Button>
      {echec ? (
        <p role="alert" className="basis-full text-sm text-destructive">
          {echec}
        </p>
      ) : null}
    </li>
  );
}
