---
id: TCK-3210
title: "L'espace perdu pendant que l'écran est ouvert se dit, au lieu de se lire comme une agence vide"
status: done
phase: P2
family: front
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-3208]
blocks: []
spec_refs:
  features:
    - "docs/features.md#profils--contexte-actif-tck-138--tck-142"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-262--écran-resté-ouvert-quand-le-droit-tombe-ou-que-la-relecture-échoue"
  adr:
    - "docs/adr/0004-profil-actif-resolu-par-middleware.md"
tags: [front, profils, pistes]
---

## Objectif utilisateur

La personne retirée d'une agence voit qu'elle n'y a plus accès, au lieu de listes vides qui se lisent comme des
données effacées.

## Contexte

Réf : **P262.04** du fichier de pistes, `validé` (V7).

Après un retrait, les listes rendent 200 et zéro ligne. La coque relit déjà `/api/me/profiles` au retour sur l'onglet,
et personne ne comparait la réponse au profil que tient `AuthContext`.

## Décision du porteur

validé — quand une relecture réussie de `useMyProfiles` ne rend plus le profil tenu par `AuthContext`, l'application oublie le cache d'espace, relit le compte et montre « Vous n'avez plus accès à cet espace. » (« You no longer have access to this space. »), avec « Choisir un autre espace » s'il en reste un, sinon « Aller à l'accueil » ; jamais sur une panne de lecture, et sans bascule muette ; à livrer avec P262.01

## Contrat de données

- Lecture existante : `GET /api/me/profiles`, relue une fois de plus quand le profil tenu y manque.
- `DELETE /api/me/active-profile` (BFF, sans appel à l'API) : efface le cookie du profil actif, 204.

## Direction UX / Artistique

`EmptyState` nu, plein écran, un seul bouton : l'état remplace la coque, dont le menu serait celui de l'agence perdue.

## Contraintes strictes (métier)

- Jamais sur une panne de lecture ; jamais de bascule sans geste.

## Delta à produire

- [x] `EspaceAccessible`, monté par la mise en page de `/app` autour de la coque.
- [x] `DELETE /api/me/active-profile`.
- [x] Textes `fr` et `en` ; en `wo`, le texte français, à traduire.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Une relecture réussie sans le profil tenu : l'état remplace la coque, le cache d'espace est oublié, le
  compte est relu, aucune liste ne repart et aucune écriture ne part.
- [x] AC2 — « Choisir un autre espace » s'il en reste un, « Aller à l'accueil » sinon ; en panne, le geste reste offert.
- [x] AC3 — Une relecture en 503 ou en 429 ne dit rien.
- [x] AC4 — Une liste en cache plus vieille que l'espace ne suffit pas.
- [x] AC5 — Sans profil tenu (client, impersonation), rien ne s'affiche.

## Hypothèses

- L'absence se confirme par une seconde lecture : la liste en cache peut dater d'avant un espace ouvert à l'instant.
- Les deux boutons effacent le cookie puis rechargent `/app` en entier : la mise en page lie l'espace restant, ou
  demande lequel quand il y en a plusieurs.

## Hors périmètre

- Les écrans hors de `/app` (favoris, console).
- Une saisie en cours est perdue quand cet état s'affiche : il remplace tout l'écran, comme décidé.

## Notes d'implémentation

- Le composant est neuf : avant lui, rien ne s'affichait. L'épreuve est l'ablation, chacune rouge : l'état (4), la
  confirmation (1), l'oubli du cache (1), la relecture du compte (1).
- L'oubli du cache part du montage de l'état, la coque déjà démontée : plus tôt, les listes ouvertes repartiraient
  sous l'espace perdu.
- Première forme écartée : relire tant que le profil manque. Elle bouclait sans fin ; le doute porte la date de la
  lecture qui l'a fait naître.
