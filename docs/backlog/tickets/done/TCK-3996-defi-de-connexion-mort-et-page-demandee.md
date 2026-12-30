---
id: TCK-3996
title: "Connexion Google interrompue : le défi mort ne prend plus de code, et la page demandée suit jusqu'à la connexion"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-589, TCK-2777]
blocks: []
spec_refs:
  features:
    - "docs/features.md#1-authentification--compte-utilisateur"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-340--étapes-dun-parcours-dont-la-preuve-davant-ne-vaut-plus"
tags: [front, auth, oauth, pistes]
---

## Objectif utilisateur

Quand la connexion par Google échoue ou expire, la personne voit quoi faire, et retrouve la page qu'elle voulait une fois connectée.

## Contexte

Réf : **P340.07** du fichier de pistes. Un défi de second facteur expiré laissait la saisie ouverte, et tout échec oubliait la page de départ, sauf `/publish` (TCK-2777).

## Décision du porteur

sur `oauth_challenge_invalid`, l'écran retire la saisie et propose « Se reconnecter » ; ce bouton, « Annuler » et un échec de Google mènent à la connexion avec la page demandée en `redirect`, filtrée par `destinationInterne` au départ et à l'arrivée, suivie seulement une fois la session ouverte ; aucune autre erreur ne retire la saisie ; tests : défi expiré → aucune saisie, aucun second envoi ; retour puis connexion → la réservation de départ ; adresse externe mémorisée → ignorée ; sans session → la page mémorisée n'est jamais suivie ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- [x] `DefiSecondFacteur` : sur `oauth_challenge_invalid` seulement, le refus et « Se reconnecter » à la place de la saisie.
- [x] Page de retour : tout départ vers la connexion porte la page demandée en `redirect`, filtrée.

## Critères d'acceptation

- [x] AC1 — défi mort → aucune saisie, un seul envoi, « Se reconnecter ».
- [x] AC2 — code faux, trop d'essais, autre 422, panne → la saisie reste.
- [x] AC3 — « Se reconnecter », « Annuler », échec de Google → la connexion avec la réservation en `redirect`.
- [x] AC4 — adresse externe mémorisée → aucun `redirect`.
- [x] AC5 — sans session, la page mémorisée n'est jamais ouverte.

## Hors périmètre

- Le retour sur `/publish` et sa liste blanche (TCK-2777) ne changent pas. L'API non plus.

## Notes d'implémentation

- Un défi mort d'un départ de `/publish` ramène à la feuille de publication, comme « Annuler » aujourd'hui.
- Le filtre à l'arrivée est celui de la connexion et de `/onboarding/intention`, inchangés.
- Ablations : filtre retiré → 4 rouges ; défi mort non reconnu → 1.
