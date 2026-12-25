---
id: TCK-3690
title: "Une déconnexion finit par un chargement complet : « Précédent » ne rend plus les pages du compte"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-319--écrans-rendus-par-lhistorique-après-un-départ-vers-un-autre-site-ou-une-déconnexion"
tags: [front, auth, donnees-personnelles, historique, pistes]
---

## Objectif utilisateur

Qui se déconnecte d'un téléphone prêté ou d'un poste d'agence est sûr que la personne suivante ne relira pas ses pages par le bouton « Précédent ».

## Contexte

Réf : **P319.03** du fichier de pistes. La sortie était une navigation de Next (`router.replace`, `router.push`) : le document restait, avec les pages rendues sous le compte dans la mémoire du routeur. « Précédent » les réaffichait sans repasser par le proxy.

**Décision du porteur** : décision 246 du 2026-12-25, chargement complet de l'accueil, dans un seul geste que partagent tous les menus.

## Contrat de données

- Aucun changement : `useAuth().logout()` garde la révocation, son délai et le vidage local.

## Contraintes strictes (métier)

- L'accueil localisé reste la destination (TCK-633), et l'on ne part qu'après la révocation (TCK-509).

## Delta à produire

- [x] `useSeDeconnecter` et `chargerLaPage` (`window.location.replace`).
- [x] Les sept menus passent par lui : `UserMenu`, `MenuDuCompte`, `FeuilleDuCompte`, `CompteDeConsole`, `BoutonDeDeconnexion`, `EcranDuCompte`, `MenuMonEspace`.
- [x] Garde : `AuthContext.chemin-unique.test.ts` refuse un écran qui prend `logout` au contexte sans être nommé.

## Critères d'acceptation

- [x] AC1 — Après « Déconnexion », « Précédent » mène à la connexion, sans aucune donnée du compte : coordonnées du profil, liste et fiche client, console.
- [x] AC2 — La destination reste l'accueil dans la langue de la personne, après la révocation.
- [x] AC3 — Les sept menus font ce geste, et un menu neuf qui l'oublie rougit la garde.

## Hors périmètre

- Les deux écrans qui ferment une session SANS quitter la page, pour continuer sous un autre compte : l'invitation et la réclamation d'annonces. Ils s'ouvrent depuis un lien reçu, et la décision porte sur les menus.

## Notes d'implémentation

- Rejoué dans Chrome sur un `next build`, avec une API et une base jetables : profil, client et console → « Précédent » rend `/auth/login`. Au téléphone (`/app/profile`), le document est neuf après la sortie ; le parcours joué n'y plaçait pas de page du compte derrière l'accueil.
- Ablation sous `next dev`, avec `router.replace` : « Précédent » rend `/app/profile` avec le nom et l'e-mail, et `/app/customers` avec les clients de l'agence.
- Cache d'historique du navigateur (`pageshow`, `persisted`) : la page quittée ne peut pas revenir, son entrée est remplacée ; et `/app/*`, `/super-admin`, `/fr` et `/fr/properties` répondent `no-store` (relevé sur le `next build`). Départ d'une page publique rejoué : « Précédent » rend la page publique, sans le nom.
