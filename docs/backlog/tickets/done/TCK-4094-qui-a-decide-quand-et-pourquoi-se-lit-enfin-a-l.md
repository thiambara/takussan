---
id: TCK-4094
title: "Qui a décidé, quand et pourquoi se lit enfin à l'écran"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md"
  adr:
    - "docs/adr/0130-l-engagement-est-un-objet-du-fil.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-394--champs-de-décision-servis-et-jamais-lus"
tags: [front, messagerie, visites, rapprochement, pistes]
---

## Objectif utilisateur

Une décision enregistrée se lit là où on en a besoin : son motif, son auteur, sa date.

## Contexte

Réf : **P394.01**, **P394.02**, **P394.03**, **P394.04** du fichier de pistes. L'API servait quatre décisions qu'aucun écran ne montrait en entier.

## Décision du porteur (déléguée)

> Le motif d'une réouverture se montre à tous les participants du fil : le commentaire de la carte le taisait, l'ADR-0130 ne l'interdit pas (il ne l'exclut que de `data`).

## Contraintes strictes (métier)

- Rien de neuf dans l'API.
- Sans auteur connu, l'écran reste celui d'avant.

## Delta à produire

- [x] Carte d'engagement : date et motif de la réouverture.
- [x] Fiche de visite : qui a annulé.
- [x] Paiements ignorés : par qui.
- [x] Relevé finalisé : date et nom (`include=finalizedBy`).

## Critères d'acceptation

- [x] AC1 — Engagement rouvert → date et motif ; jamais rouvert → rien.
- [x] AC2 — Visite annulée sans motif → l'auteur quand même.
- [x] AC3 — Relevé sans nom → la date seule.

## Hors périmètre

- Les champs servis en simple identifiant, sans nom.
