---
id: TCK-3906
title: "Le prestataire qui a quitté une agence n'y revient que par une invitation qu'il accepte"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#39-serviceprovideragencycollaboration-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-334--écritures-dapi-qui-reposent-un-état-actif-sans-lire-celui-quelles-remplacent"
tags: [api, front, service-providers, notifications, pistes]
---

## Objectif utilisateur

Un prestataire qui quitte une agence n'est pas remis à son carnet sans son accord, et chacun apprend le geste de l'autre.

## Contexte

Réf : **P334.03** du fichier de pistes. L'agence rouvrait par `active` une collaboration que le prestataire avait quittée, sans avis ni accord, et pouvait aussitôt lui assigner une intervention.

## Décision du porteur

> la fin d'une collaboration garde son auteur dans `metadata` (`ended_by`, `ended_at`), comme la pause ; posée par le prestataire, elle ne se rouvre que par une invitation de l'agence qu'il accepte, et la reprise directe rend un 422 à code ; posée par l'agence, ou sans auteur connu, la reprise reste celle d'aujourd'hui ; l'invitation d'un prestataire parti reprend la même ligne, une seule ligne vivante par couple (AC7 de TCK-592) ; l'autre partie reçoit un avis à la fin et à la reprise ; tests : fin par le prestataire puis `active` par l'agence → refus et collaboration toujours `ended`, invitation acceptée → `active` sur la même ligne, fin par l'agence puis reprise → 200, avis reçus par l'autre seulement ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- Une seule ligne vivante par couple (AC7 de TCK-592) : l'invitation acceptée reprend la même.
- Une fin d'avant ce ticket, sans auteur, se reprend comme avant.
- L'avis part à l'autre partie seulement, après le commit.

## Delta à produire

- [x] `metadata.ended_by` et `metadata.ended_at` à la fin ; retirés à la réouverture.
- [x] Reprise directe d'une fin posée par le prestataire → 422 `maintenance.collaboration_ended_by_provider`.
- [x] Trois codes d'avis : `provider_collaboration.ended_by_provider`, `.ended_by_agency`, `.resumed`, rendus à l'API et dans la cloche.

## Critères d'acceptation

- [x] AC1 — Fin par le prestataire, puis `active` par l'agence → 422 à code, collaboration toujours `ended`.
- [x] AC2 — Invitation acceptée → `active` sur la même ligne, sans trace de la fin.
- [x] AC3 — Fin par l'agence, puis reprise → 200.
- [x] AC4 — Les avis vont à l'autre partie seule : administrateurs de l'agence, ou prestataire.

## Hors périmètre

- L'écran du prestataire pour quitter une agence (P335.05).
- La pause reste sans avis : la décision ne vise que la fin et la reprise.

## Notes d'implémentation

- La fin et la reprise verrouillent le profil puis relisent la collaboration, comme la pause (TCK-3904).
- Un code neuf passe par quatre endroits : `NotificationCode` (type, préférence, paramètres), `NotificationClassification`, `lang/*/notifications.php` et les messages du front.
- Ablation : sans le refus ni les avis, 2 rouges.
