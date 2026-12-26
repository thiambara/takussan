'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { GesteMotive } from '@/components/payments/GesteMotive';
import { Button } from '@/components/ui/button';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { useAnnulBookingPayment } from '@/lib/queries/bookings';
import type { BookingPayment } from '@/types/booking';

/**
 * P349.06 (ADR-0158, point 1) — « Saisi par erreur », distinct de « Rembourser » : la somme n'est jamais entrée, personne
 * n'est averti d'un remboursement. Monté sur `abilities.annul`, que l'API juge (l'auteur le jour même, puis l'administrateur).
 */
export function SaisiParErreur({ paiement }: { readonly paiement: BookingPayment }) {
  const t = useTranslations('bookings.detail.saisiParErreur');
  const f = useFormatteurs();
  const annuler = useAnnulBookingPayment(paiement.booking_id);
  const [ouvert, setOuvert] = useState(false);

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOuvert(true)}>
        {t('action')}
      </Button>
      {ouvert ? (
        <GesteMotive
          titre={t('action')}
          effet={t('effet', { montant: f.montantCourt(paiement.amount, paiement.currency) })}
          confirmer={t('confirmer')}
          fait={t('fait')}
          echec={t('echec')}
          enCours={annuler.isPending}
          valider={(reason) => annuler.mutateAsync({ paymentId: paiement.id, reason })}
          onFermer={() => setOuvert(false)}
        />
      ) : null}
    </>
  );
}
