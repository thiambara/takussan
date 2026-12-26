---
id: TCK-3910
title: "Une demande d'effacement en cours ne se réécrit pas"
status: done
phase: P1
family: backend
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#56-accountdeletionrequest-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-334--écritures-dapi-qui-reposent-un-état-actif-sans-lire-celui-quelles-remplacent"
tags: [api, rgpd, account, pistes]
---

## Objectif utilisateur

Redemander l'effacement de son compte ne repousse pas l'échéance déjà fixée et n'en efface pas le motif.

## Contexte

Réf : **P334.05** du fichier de pistes. `requestDeletion()` réécrivait la ligne par `updateOrCreate` : une seconde demande repoussait l'échéance de trente jours et vidait le motif de l'opérateur.

## Décision du porteur

> une demande d'effacement en cours ne se réécrit pas : en redemander un rend celle qui existe, échéance, motif et origine inchangés, sans nouveau courriel ; si l'effacement en cours vient de la plateforme, la demande de la personne s'inscrit au registre des droits, avec la même échéance ; la personne peut toujours annuler ; livré avec P334.04 ; tests : seconde demande vingt jours plus tard → même ligne, même échéance, même motif ; annulation puis nouvelle demande → nouvelle échéance

## Contraintes strictes (métier)

- Livré avec P334.04 (TCK-3908), dont il lit l'origine.
- La personne peut toujours annuler.

## Delta à produire

- [x] Une demande en cours est rendue telle quelle, sans courriel, sous le verrou de la ligne du compte.
- [x] Si elle vient de la plateforme, la demande de la personne s'inscrit une fois au registre, avec la même échéance.

## Critères d'acceptation

- [x] AC1 — Seconde demande vingt jours plus tard → même ligne, même échéance, même motif, un seul courriel.
- [x] AC2 — Effacement de la plateforme redemandé deux fois par la personne → une entrée au registre, à l'échéance de l'effacement ; `withdrawn` à l'annulation.
- [x] AC3 — Annulation puis nouvelle demande → nouvelle échéance.

## Hors périmètre

- Un opérateur qui efface un compte dont la personne a déjà demandé l'effacement reçoit la demande de la personne : l'origine reste la personne, et son motif à lui ne vit que dans le journal.

## Notes d'implémentation

- `PrivacyRequest` recalcule `due_at` depuis `received_at` à la création : l'échéance de l'effacement se pose par une seconde écriture.
- Ablation : sans la relecture de la demande en cours, 2 rouges.
