---
id: TCK-3361
title: "Une retouche qui retire l'annonce du site le dit à qui l'enregistre"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-279---publié---en-ligne---ce-que-disent-les-gestes-dun-bien-que-la-modération-ou-la-vérification-retient"
tags: [back, front, biens, moderation, pistes]
---

## Objectif utilisateur

L'agent qui change le prix d'un bien en ligne sait que l'annonce quitte le site jusqu'à sa validation.

## Contexte

Réf : **P279.07** du fichier de pistes, `validé (délégué)`. Critère accordé : V7 (message). Le retrait est décidé par ADR-0043, amendement du 2026-11-16 ; le formulaire ne lisait pas le statut rendu.

## Décision du porteur (déléguée)

> après l'enregistrement seulement : quand le bien n'était pas `pending_review` à l'ouverture du formulaire et l'est une fois tout enregistré, équipements compris, l'écran dit « Modifications enregistrées. L'annonce est retirée du site jusqu'à sa validation par l'administrateur de l'agence. » (`en` : « Changes saved. The listing is off the site until the agency administrator approves it. », texte français en `wo`), par un message qui reste lisible après le retour à la liste ; dans tous les autres cas, « Modifications enregistrées. » comme aujourd'hui ; l'écran lit l'état rendu par l'API et ne devine pas la règle de modération ; le retrait lui-même ne change pas. Tests : prix changé et réponse `pending_review` → le message le dit ; équipement seul changé → de même ; bien déjà en file, ou resté en ligne → texte d'aujourd'hui ; reste : prévenir avant l'enregistrement, et les messages de l'ajout ou du retrait d'une photo

## Reste à faire

- Prévenir avant l'enregistrement, et les messages de l'ajout ou du retrait d'une photo.

## Contrat de données

- `PUT /api/properties/{id}`, inchangé : `data.status`.
- `POST /api/properties/{id}/tags` rend en plus `property.status`, le statut du bien après la synchronisation.

## Delta à produire

- [x] `PropertyTagController::sync()` rend `property.status`.
- [x] Formulaire d'édition : message de retrait par un toast, que la coque porte après le retour à la liste.

## Critères d'acceptation

- [x] AC1 — Bien en ligne à l'ouverture, `pending_review` après l'enregistrement : le message dit le retrait.
- [x] AC2 — Équipement seul changé, qui renvoie le bien en file : de même.
- [x] AC3 — Bien déjà en file, ou resté en ligne : « Modifications enregistrées. »

## Hors périmètre

- La règle de modération elle-même.
- L'assistant de création : le bien n'y est pas encore publié.

## Notes d'implémentation

- Si les équipements échouent après l'enregistrement du bien, l'avertissement d'avant s'affiche seul ; le retrait se dit à l'enregistrement réussi suivant, l'état d'ouverture n'ayant pas bougé.
- Ablations, chacune remise : statut des équipements ignoré → 1 rouge ; état d'ouverture ignoré → 1 rouge.
- Écran non ouvert au navigateur.
