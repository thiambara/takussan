---
id: TCK-3459
title: "Un particulier resoumet son annonce masquée par la plateforme"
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
  models:
    - "docs/models-spec.md#modération-tck-597"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-279---publié---en-ligne---ce-que-disent-les-gestes-dun-bien-que-la-modération-ou-la-vérification-retient"
tags: [back, biens, moderation, pistes]
---

## Objectif utilisateur

Un particulier dont l'annonce a été masquée par la plateforme la corrige et la renvoie, au lieu de la perdre.

## Contexte

Réf : **P279.03** du fichier de pistes, `validé`. Critères accordés : V7, et V2 nommé par la recommandation. ADR-0043 § 4, amendé le 2026-12-24 : « l'espace individuel resoumet aussi ».

## Décision du porteur

> `resubmit` s'ouvre à un espace individuel pour un bien sous verrou plateforme seulement (`isUnderPlatformHold()`) ; `approve` et `reject` lui restent fermés, et le verrou n'est levé que par l'approbation d'un super-admin ; le bandeau affiche le motif rendu par l'API au lieu de « Veuillez réessayer » ; tests : particulier, annonce masquée → resoumission 200 et visible dans la file de la console, `publish` toujours refusé avant l'approbation, bien non verrouillé → 403 comme aujourd'hui ; spec : ADR-0043 § 4, écrite ou amendée par la session

## Contrat de données

- `POST /api/properties/{id}/resubmit` : même forme ; 200 pour un espace `individual` si le bien est sous verrou plateforme, 403 `agency.standard_only` sinon.

## Delta à produire

- [x] `PropertyModerationController::resubmit` : la garde du type d'espace ne vaut que pour un bien sans verrou.
- [x] Tests dans `PropertyReportDecisionTest`.

## Critères d'acceptation

- [x] AC1 — Espace individuel, annonce masquée : resoumission 200, bien dans la file de la console, approuver et refuser → 403, publier → 422 avant l'approbation.
- [x] AC2 — Après l'approbation de la console : verrou levé, le particulier publie.
- [x] AC3 — Bien refusé sans verrou : 403 `agency.standard_only`, inchangé.
- [x] AC4 — Le bandeau affiche le motif rendu par l'API.

## Hors périmètre

- Une modération propre à l'espace individuel (TCK-686).

## Notes d'implémentation

- AC4 était déjà livré par TCK-3355 : `PropertyModerationBanner` lit `useMessageErreurApi`, et son test « au refus : le motif rendu par l'API » le garde. Aucun fichier du front n'est touché.
- Ablations, chacune remise : garde rétablie pour tous → le cas masqué rougit ; garde retirée pour tous → le cas sans verrou rougit.
