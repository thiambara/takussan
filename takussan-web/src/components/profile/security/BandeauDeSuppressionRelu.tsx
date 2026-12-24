'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

import { getAccountDeletionRequestAction } from '@/app/actions/account-deletion';
import type { AccountDeletionRequest } from '@/lib/account-deletion';

import { AccountDeletionBanner } from './AccountDeletionBanner';

/**
 * P286.09 (TCK-3396) — à la place du bandeau quand le layout n'a pas pu lire la demande de suppression. Un layout
 * partagé n'est pas rendu de nouveau à la navigation : sans relecture, le compte à rebours et l'annulation
 * manquaient partout jusqu'à un rechargement complet.
 *
 * Relit à l'arrivée, puis à chaque changement de page tant qu'aucune lecture n'a réussi ; ni minuterie, ni message :
 * une erreur permanente inquiéterait surtout des comptes qui n'ont rien demandé.
 */
export function BandeauDeSuppressionRelu() {
  const chemin = usePathname();
  /** `undefined` : aucune lecture n'a encore réussi. */
  const [demande, setDemande] = useState<AccountDeletionRequest | null | undefined>(undefined);
  const inconnue = demande === undefined;

  useEffect(() => {
    if (!inconnue) return;
    getAccountDeletionRequestAction().then(
      (lue) => {
        // La première réussite fait foi : une réponse partie avant une annulation ne ramène pas le bandeau.
        if (lue.ok) setDemande((connue) => (connue === undefined ? lue.data : connue));
      },
      () => undefined,
    );
  }, [chemin, inconnue]);

  if (!demande || demande.executed_at) return null;
  return <AccountDeletionBanner daysRemaining={demande.days_remaining} onCancelled={() => setDemande(null)} />;
}
