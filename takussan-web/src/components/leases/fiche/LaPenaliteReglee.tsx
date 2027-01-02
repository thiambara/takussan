'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { checkoutEnCours, type CheckoutEnCours } from '@/components/payments/checkout-en-cours';
import { GesteMotive } from '@/components/payments/GesteMotive';
import type { Reglement } from '@/components/payments/SaisirUnReglement';
import { useToast } from '@/components/ui/toast';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import type { Locale } from '@/i18n/config';
import { formatCurrency, formatDate } from '@/lib/format';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { useAnnulLateFee, useMarkLateFeePaid } from '@/lib/queries/leases';
import type { LeasePayment } from '@/types/lease';
import { PasserOutreDialog } from '../PasserOutreDialog';

const SaisirUnReglement = dynamic(() => import('@/components/payments/SaisirUnReglement').then((m) => m.SaisirUnReglement));

interface LigneProps {
  readonly leaseId: number;
  readonly echeance: LeasePayment;
  readonly periode: string;
  readonly onFermer: () => void;
}

/**
 * P349.04 — « Marquer la pénalité réglée » : le moyen et la date se saisissent, rien ne part à l'ouverture. Un paiement en
 * ligne en cours se passe outre avec un motif, pour qui le peut (TCK-593, M5) ; la saisie le suit.
 */
export function MarquerLaPenaliteReglee({ leaseId, echeance, periode, peutPasserOutre, onFermer }: LigneProps & { readonly peutPasserOutre: boolean }) {
  const t = useTranslations('lease.schedule.lateFee');
  const tFiche = useTranslations('lease.fiche.echeancier');
  const tGateway = useTranslations('payments.gateway');
  const locale = useLocale() as Locale;
  const f = useFormatteurs();
  const toast = useToast();
  const messageErreur = useMessageErreurApi();
  const marquer = useMarkLateFeePaid(leaseId);
  const [bloquee, setBloquee] = useState<{ checkout: CheckoutEnCours; reglement: Reglement } | null>(null);
  // P287.03 (ADR-0133 § 14) — le refus du passage outre se dit dans son dialogue.
  const [refus, setRefus] = useState<string | null>(null);

  function regle() {
    toast.add({ title: t('markedPaid'), type: 'success' });
    onFermer();
  }

  async function valider(reglement: Reglement) {
    try {
      await marquer.mutateAsync({ paymentId: echeance.id, ...reglement });
    } catch (err) {
      const checkout = checkoutEnCours(err);
      if (checkout === null) throw err;
      if (peutPasserOutre) {
        setBloquee({ checkout, reglement });
        return;
      }
      // Passe 3 (m3) — qui ne peut pas passer outre lit lequel, et jusqu'à quand.
      throw new Error(
        tGateway('error.checkoutInProgress', {
          amount: formatCurrency(checkout.montant, locale, { currency: checkout.devise }),
          time: formatDate(checkout.reessayerApres, locale, { dateStyle: undefined, timeStyle: 'short' }),
        }),
        { cause: err },
      );
    }
    regle();
  }

  async function passerOutre(reglement: Reglement, motif: string) {
    setRefus(null);
    try {
      await marquer.mutateAsync({ paymentId: echeance.id, ...reglement, override_open_checkout: true, override_reason: motif });
    } catch (err) {
      setRefus(messageErreur(err, t('markFailed')));
      return;
    }
    regle();
  }

  if (bloquee !== null) {
    return (
      <PasserOutreDialog
        textes={{
          titre: t('override.title'),
          description: (amount) => t('override.description', { amount }),
          confirmer: t('override.confirm'),
          motif: t('override.reason'),
          motifExemple: t('override.reasonPlaceholder'),
          enregistrer: t('override.submit'),
          annuler: t('override.cancel'),
        }}
        checkout={bloquee.checkout}
        occupe={marquer.isPending}
        refus={refus}
        onAnnuler={onFermer}
        onConfirmer={(motif) => void passerOutre(bloquee.reglement, motif)}
      />
    );
  }

  return (
    <SaisirUnReglement
      titre={tFiche('marquerPenalite')}
      effet={t('saisie', { periode })}
      montant={f.montantCourt(echeance.late_fee_outstanding, echeance.currency)}
      confirmer={t('enregistrer')}
      valider={valider}
      onFermer={onFermer}
    />
  );
}

/** P349.04 — le règlement de la pénalité saisi par erreur s'annule seul. Monté sur `abilities.annul_late_fee`. */
export function AnnulerLaPenaliteReglee({ leaseId, echeance, periode, onFermer }: LigneProps) {
  const t = useTranslations('lease.schedule.lateFee.annulation');
  const f = useFormatteurs();
  const annuler = useAnnulLateFee(leaseId);

  return (
    <GesteMotive
      titre={t('action')}
      effet={t('effet', { periode, montant: f.montantCourt(echeance.late_fee_amount ?? 0, echeance.currency) })}
      confirmer={t('action')}
      fait={t('fait')}
      echec={t('echec')}
      enCours={annuler.isPending}
      valider={(reason) => annuler.mutateAsync({ paymentId: echeance.id, reason })}
      onFermer={onFermer}
    />
  );
}
