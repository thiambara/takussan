'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { rememberProviderPreference, useInitiatePayment, type GatewayPaymentType, type GatewayProvider } from '@/hooks/useInitiatePayment';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import type { Locale } from '@/i18n/config';
import { formatCurrency, formatDate } from '@/lib/format';
import { REFUS_DITS_AU_CLIENT } from '@/lib/reservations/appel-du-client';

import { checkoutEnCours, ESSAI_ECHOUE_ENCORE_OUVERT } from './checkout-en-cours';

/**
 * Ouvrir le paiement d'une ligne chez un fournisseur, puis y envoyer le payeur. Une seule écriture,
 * lue par le sélecteur générique (`PaymentProviderPicker`) et par la feuille du locataire (TCK-2650) :
 * les adresses de retour et d'annulation portent la même référence (TCK-1291), et un checkout déjà
 * ouvert à un autre montant se dit avec son montant et son heure (passe 2, N2).
 *
 * TCK-3992 — le départ suit la réponse de l'API, et seulement si l'écran qui l'a demandé est resté ouvert
 * (`ouverte`) : fermer, c'est renoncer. Le paiement déjà ouvert suit alors sa reprise ou son expiration.
 */
export function useLancerLePaiement(paymentType: GatewayPaymentType, paymentId: number, ouverte: boolean) {
  const t = useTranslations('payments.gateway');
  const locale = useLocale() as Locale;
  // TCK-3245 — le payeur d'une réservation lit que le bien n'est plus disponible, pas la consigne donnée à l'agence.
  // La phrase est aussi dans `payments.gateway` : lire `bookings` ici l'enverrait à quatre sections qui n'en ont pas l'usage.
  const messageErreur = useMessageErreurApi({ tables: [{ t, codes: REFUS_DITS_AU_CLIENT }] });
  const initiate = useInitiatePayment(paymentType, paymentId);
  const [erreur, setErreur] = useState<string | null>(null);
  // Une ouverture, un numéro : une réponse reçue après la fermeture, même suivie d'une réouverture, n'est plus attendue.
  const ouverture = useRef(0);
  useEffect(() => {
    if (!ouverte) return;
    return () => {
      ouverture.current += 1;
    };
  }, [ouverte]);

  async function lancer(provider: GatewayProvider): Promise<void> {
    setErreur(null);
    const demandee = ouverture.current;
    try {
      // TCK-1291 (P131.01) — l'adresse d'annulation porte la même référence que celle de retour :
      // sans elle, Wave et Orange Money retombent sur `…/return?status=failed` nu, que la page de
      // retour rend en « Lien de retour incorrect ».
      const retour = (statut: 'pending' | 'failed') =>
        typeof window !== 'undefined'
          ? `${window.location.origin}/app/payments/return?status=${statut}&payment_type=${paymentType}&payment_id=${paymentId}`
          : undefined;
      const result = await initiate.mutateAsync({
        provider,
        returnUrl: retour('pending'),
        cancelUrl: retour('failed'),
      });
      rememberProviderPreference(provider);
      if (ouverture.current !== demandee) return;
      const url = result.data?.checkout_url;
      if (url && typeof window !== 'undefined') {
        window.location.href = url;
      }
    } catch (e) {
      if (ouverture.current !== demandee) return;
      // Passe 2, N2 — un checkout vit déjà, à un autre montant : on dit lequel, et jusqu'à quand.
      const enCours = checkoutEnCours(e);
      // ADR-0160, point 7 — l'essai échoué vit peut-être encore chez l'autre moyen de paiement.
      const encoreOuvert = checkoutEnCours(e, ESSAI_ECHOUE_ENCORE_OUVERT);
      if (encoreOuvert) {
        setErreur(t('error.essaiEncoreOuvert', { time: formatDate(encoreOuvert.reessayerApres, locale, { dateStyle: undefined, timeStyle: 'short' }) }));
        return;
      }
      setErreur(
        enCours
          ? t('error.checkoutInProgress', {
              amount: formatCurrency(enCours.montant, locale, { currency: enCours.devise }),
              time: formatDate(enCours.reessayerApres, locale, { dateStyle: undefined, timeStyle: 'short' }),
            })
          : messageErreur(e, t('error.generic')),
      );
    }
  }

  return { lancer, erreur, enCours: initiate.isPending };
}
