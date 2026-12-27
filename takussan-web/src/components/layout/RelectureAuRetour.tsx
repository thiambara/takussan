'use client';

import { useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

import { prendreLaMarque } from '@/lib/marque-d-ecriture';

/** L'adresse que la coque a rendue ; `null` quand elle n'est pas montée (page publique, console). */
let rendue: string | null = null;
/** Un déplacement dans l'historique a changé d'adresse, et sa page n'est pas encore rendue. */
let retour = false;

/** La requête repasse par `URLSearchParams` : la barre d'adresse écrit `%20` là où le crochet de Next rend `+`. */
function adresse(chemin: string | null, requete: string): string {
  return `${chemin ?? ''}?${new URLSearchParams(requete).toString()}`;
}

function adresseDeLaFenetre(): string {
  return adresse(window.location.pathname, window.location.search);
}

// Au niveau du module, comme `usePositionDuContenu` : revenir d'une page publique remonte la coque, qui n'était pas là pour
// entendre l'événement. En capture : React peut rendre la page dans l'événement même, avant un écouteur ordinaire.
if (typeof window !== 'undefined') {
  window.addEventListener(
    'popstate',
    () => {
      retour = adresseDeLaFenetre() !== rendue;
    },
    true,
  );
}

/**
 * La page `courante` vient d'être rendue : doit-elle être relue ? Hors de l'effet, parce que le React Compiler y déplace la
 * lecture d'une variable de module après son effacement (TCK-3909).
 */
function pageRendue(courante: string): boolean {
  rendue = courante;
  if (!retour || courante !== adresseDeLaFenetre()) return false;
  retour = false;
  return prendreLaMarque();
}

function coqueDemontee(): void {
  rendue = null;
}

/**
 * TCK-3948 (P322.08, ADR-0149) — au retour (ou à l'avance), Next rend la page de sa mémoire. Si une écriture a réussi depuis
 * la dernière relecture, la page se relit UNE fois, après son rendu : avant, la relecture porterait sur la page quittée.
 * Fermer une feuille émet aussi un `popstate`, à la même adresse (`useFermeAuRetour`) : rien ne se relit, la marque reste.
 */
export function RelectureAuRetour() {
  const chemin = usePathname();
  const requete = useSearchParams().toString();
  const { refresh } = useRouter();

  useEffect(() => {
    if (pageRendue(adresse(chemin, requete))) refresh();
    return coqueDemontee;
  }, [chemin, requete, refresh]);

  return null;
}
