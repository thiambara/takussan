---
id: TCK-3763
title: "Une visite dont l'heure est passée ne se confirme plus sans heure neuve"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#17-propertyvisit-"
    - "docs/models-spec.md#136-actionlink-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-325--deux-échéances-sur-le-même-objet-dont-la-plus-courte-défait-la-plus-longue"
tags: [backend, frontend, visit, action-link, pistes]
---

## Objectif utilisateur

Un visiteur ne reçoit plus « votre visite est confirmée » pour un jour écoulé ; l'agence et le bailleur fixent une autre heure.

## Contexte

Réf : **P325.05** du fichier de pistes. Ni la confirmation, ni le lot, ni le lien d'action ne lisaient l'heure de la visite.

## Décision du porteur

> confirmer une visite dont l'heure est passée, sans heure neuve, est refusé par un code propre, sous le verrou de `ecrireLaConfirmation()`, donc par la route, le lot et le lien ; `abilities.confirm` ne change pas, et les écrans n'offrent plus que « Autre créneau » quand l'heure est passée ; le lien dit que l'heure de la visite est passée et d'écrire à l'agence, sans être consommé ; le personnel garde « Terminer » ; tests : visite d'hier → 422 et aucun avis, par les trois chemins ; visite d'hier avec une heure de demain → 200 ; textes en fr et en, le wolof portant le texte français

## Delta à produire

- [x] `GestesDeLaVisite::ecrireLaConfirmation()` : 422 `visit.time_passed`, sous le verrou, quand l'heure fixée est passée et qu'aucune heure neuve n'est envoyée.
- [x] `GET /api/a/{jeton}` : état `time_passed` ; aucun lien n'est émis ni renvoyé pour une telle visite.
- [x] Page du lien : « L'heure de la visite est passée », et d'écrire à l'agence, sans bouton.
- [x] Écrans : fiche de visite, liste (carte et tableau), accueil de l'agence et du bailleur, carte du fil, fiche client : « Autre créneau » (ou le geste équivalent déjà présent) à la place de « Confirmer ».
- [x] Textes en `fr` et `en`, texte français en `wo`.

## Critères d'acceptation

- [x] Visite d'hier → 422 et aucun avis, par la route, le lot et le lien ; le lien n'est pas consommé.
- [x] Visite d'hier avec une heure de demain → 200.
- [x] `abilities.confirm` inchangé ; le personnel garde « Terminer ».
- [x] Aucun écran n'offre plus de confirmer une heure passée.

## Hors périmètre

- Les autres gestes sur un objet dont la date est passée : angle 359.
- Les écrans sont joués par leurs tests, pas dans un navigateur.

## Notes d'implémentation

- Une demande par tranche n'a pas d'heure : `visit.time_required` reste le refus, même quand le début de la tranche est passé.
- Au bureau, le bailleur n'a pas le menu des autres gestes : le choix de l'heure est écrit en clair dans l'en-tête, sinon il perdait tout geste.
- Quatre fichiers de test du front comptaient sur des visites à date fixe, devenues passées : horloge figée, ou attente mise à jour.
- Ablations : le refus → 2 rouges ; l'état du lien → 1 rouge ; la règle du front → 5 rouges.
