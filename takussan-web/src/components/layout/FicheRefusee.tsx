import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';

import { EmptyState } from '@/components/feedback';
import { buttonVariants } from '@/components/ui/button';
import { OublierLaFiche } from './RetenirLaFiche';

/**
 * La fiche que l'API refuse (401, 403) à une page serveur — celles du client et du bailleur (TCK-3166).
 * Un état vide et non un bloc d'erreur : il n'y a rien à réessayer (TCK-291).
 */
export function FicheRefusee({
  chemin,
  liste,
  titre,
  message,
  retour,
}: {
  /** Le chemin de la fiche : une fiche qui n'est plus lisible sort des récents (TCK-2846). */
  readonly chemin: string;
  readonly liste: string;
  readonly titre: string;
  readonly message: string;
  readonly retour: string;
}) {
  return (
    <>
      <OublierLaFiche chemin={chemin} />
      {/* L'état vide n'a pas de `h1` : son titre en tient lieu, pour les lecteurs d'écran. */}
      <h1 className="sr-only">{titre}</h1>
      <EmptyState
        icon={<AlertTriangle className="size-8" aria-hidden="true" />}
        title={titre}
        description={message}
        action={
          <Link href={liste} className={buttonVariants()}>
            {retour}
          </Link>
        }
      />
    </>
  );
}
