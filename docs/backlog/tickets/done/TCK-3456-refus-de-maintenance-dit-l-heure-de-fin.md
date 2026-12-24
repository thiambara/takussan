---
id: TCK-3456
title: "Le refus d'une fenêtre de maintenance dit jusqu'à quand"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#60-maintenancewindow-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-294--ce-qui-continue-pendant-une-fenêtre-de-maintenance"
tags: [front, maintenance, erreurs, pipeline, pistes]
---

## Objectif utilisateur

Une personne dont le geste est refusé par une fenêtre de maintenance sait à quelle heure le refaire.

## Contexte

Réf : **P294.09** du fichier de pistes. « Réessayez dans quelques instants » s'affichait même pour une fenêtre de six heures, alors que l'heure de fin est dans le corps du refus.

## Décision du porteur (déléguée)

> le refus d'une fenêtre dit son heure de fin : dans `messageErreurApi`, le code `maintenance.in_progress` dont le corps porte un `maintenance.window.ends_at` lisible et à venir affiche « Maintenance en cours jusqu'au {fin}. Réessayez ensuite. » (`en` : « Maintenance in progress until {fin}. Please try again after that. » ; `wo` : le texte français), date et heure dans la langue de l'écran et le fuseau de l'application, comme le bandeau ; sans date lisible ou à venir, le texte de l'API d'aujourd'hui reste ; dans le pipeline, « Reporter » et « Plus tard » passent par `useMessageErreurApi`, avec « Impossible de déplacer la carte. Réessayez. » en repli, le 409 de la suggestion gardant son texte ; tests : 503 avec `ends_at` à venir → le texte porte l'heure de fin ; sans `ends_at` → texte de l'API ; « Reporter » et « Plus tard » refusés par la fenêtre → l'heure de fin s'affiche ; reste : désactiver ou non le paiement en ligne et les autres gestes pendant la fenêtre, l'en-tête `Retry-After`, et les autres écrans qui taisent la raison (archive des quittances, connexion par téléphone)

## Contrat de données

Refus 503 `maintenance.in_progress` de l'API, inchangé : `maintenance.window.ends_at`.

## Delta à produire

- [x] `messageErreurApi` : le code `maintenance.in_progress` avec une fin lisible et à venir dit l'heure de fin, dans la langue de l'écran, au format du bandeau.
- [x] Pipeline : « Reporter » et « Plus tard » passent par `useMessageErreurApi`.
- [x] Clés `errors.api.maintenanceUntil` et `errors.api.dateLocale` (`fr`, `en`, `wo` en français).

## Critères d'acceptation

- [x] AC1 — 503 avec `ends_at` à venir : le texte porte l'heure de fin, en `fr`, `en` et `wo`.
- [x] AC2 — `ends_at` absent, illisible ou passé : le texte de l'API.
- [x] AC3 — « Reporter » et « Plus tard » refusés par la fenêtre disent l'heure de fin ; le 409 de la suggestion garde son texte, et un refus sans raison « Impossible de déplacer la carte. Réessayez. ».

## Reste à faire

désactiver ou non le paiement en ligne et les autres gestes pendant la fenêtre, l'en-tête `Retry-After`, et les autres écrans qui taisent la raison (archive des quittances, connexion par téléphone)

## Notes d'implémentation

- `errors.api.dateLocale` est une donnée, pas un texte : `messageErreurApi` ne reçoit que le traducteur, qui ne dit pas sa langue. Une date ICU dans la phrase aurait rendu `en-US` et les mois wolofs, pas `en-GB` et `fr-SN` comme le bandeau (`toIntlLocale`).
- Effet voulu du point commun : tout écran et toute server action qui y passent disent l'heure, le paiement en ligne compris. `messageCorpsErreurBff` (corps lus par un `fetch` nu) n'est pas dans la décision et garde le texte de l'API.
- « Reporter » et « Plus tard » disent maintenant aussi les autres raisons de l'API, le repli ne servant que sans raison lisible.
- Ablations : page du pipeline d'avant → 2 rouges ; branche du point commun retirée → 3 rouges ; condition « à venir » retirée → 1 rouge.
