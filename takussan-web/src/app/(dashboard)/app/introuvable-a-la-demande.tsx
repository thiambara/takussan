'use client';

/**
 * TCK-4105 — les pièces clientes de la page introuvable, dans leur propre morceau. Une frontière
 * `not-found` part avec CHAQUE écran de son segment : sans cela, tout `/app` téléchargeait l'index de la
 * palette et le choix d'espace pour une page que presque personne ne voit.
 */
import dynamic from 'next/dynamic';

export const ListeDeSecours = dynamic(() => import('./SecoursDeLIntrouvable').then((m) => m.ListeDeSecours));
export const AutreEspaceDeLIntrouvable = dynamic(() => import('./AutreEspaceDeLIntrouvable').then((m) => m.AutreEspaceDeLIntrouvable));
export const RetourVersLaListe = dynamic(() => import('./RetourVersLaListe').then((m) => m.RetourVersLaListe));
