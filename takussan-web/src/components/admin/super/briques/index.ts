/**
 * TCK-3037 (ADR-0142 § 2) — les briques du geste de la console `/super-admin`, pour la coque (TCK-3036) et les pages
 * des familles 9 à 13 :
 *
 *  · `usePeutAgir(geste)`, `useAutorisation()`, `<Geste geste>` — une action sans le geste n'est pas rendue ;
 *  · `GardeDePageDeConsole` (coque) et `garderPageDeConsole` (pages serveur, `@/lib/navigation/garde-de-page-de-console-server`)
 *    — une page sans le geste rend « Réservé » et ne lit rien ;
 *  · `PageDeConsole`, `EtatDeLecture` — en-tête, onglets, et les deux issues d'erreur (« Réservé », « indisponible ») ;
 *  · `SousNavigation` — les onglets de page, lus dans l'inventaire et filtrés par geste ;
 *  · `PageReservee`, `LectureIndisponible`, `PastilleDeNiveau` — les états, à composer.
 *
 * Le geste d'une action est celui de SA route d'API ; la liste des gestes de l'opérateur est lue sur l'API, jamais
 * recopiée (ADR-0047 § 2).
 */
export { Geste, useAutorisation, usePeutAgir } from './Geste';
export { GardeDePageDeConsole, ReserveeDeLaPage } from './GardeDePageDeConsole';
export { EtatDeLecture, PageDeConsole, type EtatDeLectureProps } from './PageDeConsole';
export { SousNavigation } from './SousNavigation';
export { PageReservee } from './PageReservee';
export { LectureIndisponible } from './LectureIndisponible';
export { PastilleDeNiveau } from './PastilleDeNiveau';
// TCK-3085 — la barre de décision collante d'un dossier à décider (KYC, passages de TCK-3086).
export { BarreDeDecision } from './BarreDeDecision';
// TCK-3070 — le récapitulatif du geste qui touche toute la plateforme (décision 6a), puis second facteur.
export { AvantApres, RecapitulatifDuGeste, SecondFacteur, type ChangementDuGeste, type RecapitulatifDuGesteProps } from './RecapitulatifDuGeste';
