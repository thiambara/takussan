'use client';

import { useEffect, useState } from 'react';

import { brouillonServeurExiste } from './brouillon-de-publication';
import { ouvrirBrouillonLocal, type BrouillonLocal } from './brouillon-local';

/**
 * TCK-2601 — une annonce commencée sans compte attend-elle dans ce navigateur ? `null` tant que la
 * lecture n'a pas répondu, `false` au moindre doute, `'verse'` quand elle est déjà passée au brouillon
 * serveur (r1 : `/publish` mène alors à sa reprise, sans rouvrir l'assistant sans compte — un second
 * versement écraserait ce qui a été saisi depuis dans l'assistant connecté).
 *
 * `/publish` en dépend : un visiteur qui revient CONNECTÉ (rechargement, retour de Google, de la
 * vérification de l'adresse) avec une annonce gardée retrouve l'assistant et sa feuille réduite à ce
 * qui manque, au lieu d'être mené ailleurs, l'annonce oubliée. La page n'agit qu'une fois la réponse
 * connue.
 *
 * TCK-3990 (P344.05) — `'verse'` pour le SEUL compte qui l'a versée, et tant que son brouillon du serveur existe. Disparu
 * (publiée d'un autre appareil), la marque et ses photos s'effacent ici. À un autre compte ou à un visiteur, elle n'est
 * rien : ni reprise ni effacée.
 *
 * `compte` : `undefined` tant que la session n'est pas lue, `null` pour un visiteur.
 */
export function useBrouillonLocalPresent(
  compte: number | null | undefined,
  ouvrir: () => BrouillonLocal = () => ouvrirBrouillonLocal(),
): boolean | 'verse' | null {
  const [present, setPresent] = useState<boolean | 'verse' | null>(null);
  // Une lecture, pour la session trouvée à l'arrivée : la page ne relit pas le brouillon que l'assistant écrit ensuite, ni
  // quand la session s'ouvre sous lui.
  const [arrivee, setArrivee] = useState(compte);
  if (arrivee === undefined && compte !== undefined) setArrivee(compte);

  useEffect(() => {
    if (arrivee === undefined) return;
    let annule = false;
    lire(ouvrir(), arrivee)
      .then((reponse) => {
        if (!annule) setPresent(reponse);
      })
      .catch(() => {
        if (!annule) setPresent(false);
      });
    return () => {
      annule = true;
    };
    // `ouvrir` est neuve à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrivee]);
  return present;
}

async function lire(brouillon: BrouillonLocal, compte: number | null): Promise<boolean | 'verse'> {
  const enCours = await brouillon.ouvrir();
  // L'annonce commencée depuis, jamais versée, passe avant une ancienne.
  if (!enCours.verse && (enCours.valeurs !== null || enCours.photos.length > 0)) return true;
  const versee = compte === null ? null : await brouillon.annonceVersee(compte);
  if (compte === null || versee === null) return false;
  if ((await brouillonServeurExiste()) !== false) return 'verse';
  if (versee.marque.compte === compte) await brouillon.effacerVersee(compte);
  return false;
}
