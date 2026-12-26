'use client';

import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { refusDitQuandReessayer } from '@/lib/api';

/**
 * TCK-3793 (P329.07) — la phrase d'un écran ouvert par un lien : le délai ou la fin de la fenêtre quand le refus les
 * porte, sinon la phrase de l'écran. Le message d'un autre échec (« Server Error ») n'a rien à dire à qui vient d'un lien.
 */
export function usePhraseOuDelai(): (erreur: unknown, phrase: string) => string {
  const messageErreur = useMessageErreurApi();
  return (erreur, phrase) => (refusDitQuandReessayer(erreur) ? messageErreur(erreur, phrase) : phrase);
}
