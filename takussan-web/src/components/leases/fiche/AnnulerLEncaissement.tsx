'use client';

import { useTranslations } from 'next-intl';

import { GesteMotive } from '@/components/payments/GesteMotive';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { useAnnulLeasePayment } from '@/lib/queries/leases';
import type { LeasePayment } from '@/types/lease';

/** P349.01 — l'échéance notée payée par erreur redevient due. Monté sur `abilities.annul_payment`. */
export function AnnulerLEncaissement({
  leaseId,
  echeance,
  periode,
  onFermer,
}: {
  readonly leaseId: number;
  readonly echeance: LeasePayment;
  readonly periode: string;
  readonly onFermer: () => void;
}) {
  const t = useTranslations('lease.fiche.echeancier.annulation');
  const f = useFormatteurs();
  const annuler = useAnnulLeasePayment(leaseId);

  return (
    <GesteMotive
      titre={t('action')}
      effet={t('effet', { periode, montant: f.montantCourt(echeance.amount, echeance.currency) })}
      confirmer={t('action')}
      fait={t('fait')}
      echec={t('echec')}
      enCours={annuler.isPending}
      valider={(reason) => annuler.mutateAsync({ paymentId: echeance.id, reason })}
      onFermer={onFermer}
    />
  );
}
