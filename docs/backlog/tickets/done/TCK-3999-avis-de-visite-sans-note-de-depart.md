---
id: TCK-3999
title: "L'avis d'une visite ne part plus sans note choisie"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#17-propertyvisit-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-347--valeurs-quun-geste-envoie-doffice-sans-lire-celle-de-lobjet"
tags: [front, visites, avis, pistes]
---

## Objectif utilisateur

La note lue par l'agence est celle que la personne a donnée.

## Contexte

Réf : **P347.05** du fichier de pistes. Le formulaire de la fiche de visite partait de cinq étoiles : un commentaire seul envoyait `rating: 5`. L'autre écran du même avis (« Mes visites », TCK-2587) part sans note et retient l'envoi.

## Delta à produire

- `VisitFeedbackForm` part sans note ; « Envoyer » reste désactivé tant qu'aucune n'est choisie.
- Tests : `VisitFeedbackForm.test.tsx`.

## Critères d'acceptation

- [x] Aucune étoile pressée ni colorée à l'ouverture, pour le client comme pour l'agent.
- [x] Commentaire seul → aucune requête, même par la touche Entrée d'un formulaire.
- [x] Note choisie → l'avis part avec elle.

## Hors périmètre

- Les avis déjà enregistrés.

## Reste à faire

fondre les deux écrans de l'avis du client en un seul formulaire

## Notes d'implémentation

- Le test du refus de l'API envoyait sans choisir de note : il en choisit une d'abord.
