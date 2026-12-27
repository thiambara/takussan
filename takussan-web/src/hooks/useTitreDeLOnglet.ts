'use client';

import { useLayoutEffect } from 'react';

/**
 * TCK-3905 (P337.01) — le nom d'un objet dans l'onglet, quand il n'est connu qu'à la lecture du navigateur : une personne,
 * une demande de passage, un portefeuille. La page serveur exporte un titre générique ; celui-ci passe devant lui.
 *
 * Le navigateur lit le PREMIER `<title>` de `<head>`, et React insère toujours le sien devant les autres : les métadonnées
 * arrivées après ce nom le recouvraient. Ce titre se remet donc devant à chaque arrivée. Il ne touche pas à celui de Next,
 * que `document.title = …` réécrivait : au départ, le titre générique ou celui de la page suivante est là, intact.
 *
 * `null` : rien à dire encore, le titre de la page tient. `useLayoutEffect` : au départ, le nom quitte l'onglet dans le
 * même rendu que l'écran, jamais après l'arrivée du titre suivant.
 */
export function useTitreDeLOnglet(titre: string | null): void {
  useLayoutEffect(() => {
    if (titre === null) return;
    const balise = document.createElement('title');
    balise.textContent = titre;
    const passerDevant = () => {
      if (document.head.querySelector('title') !== balise) document.head.prepend(balise);
    };
    passerDevant();
    const observateur = new MutationObserver(passerDevant);
    observateur.observe(document.head, { childList: true });
    return () => {
      observateur.disconnect();
      balise.remove();
    };
  }, [titre]);
}
