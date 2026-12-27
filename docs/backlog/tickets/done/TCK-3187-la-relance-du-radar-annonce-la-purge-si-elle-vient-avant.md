---
id: TCK-3187
title: "Radar : la relance de réclamation n'annonce plus une date postérieure à la purge de l'annonce"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
  adr:
    - "docs/adr/0143-le-radar-relance-une-reclamation-par-un-texte-fixe-qui-renvoie-le-meme-lien.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-255--collecte-et-réclamations-du-radar"
tags: [api, radar, rgpd, pistes, adr-0143]
---

## Objectif utilisateur

L'annonceur relancé dispose vraiment de son lien jusqu'à la date qu'il lit.

## Contexte

Réf : **P255.03** du fichier de pistes.

La relance donnait l'échéance du lien (30 jours après l'accord), alors qu'une annonce se purge 90 jours après sa saisie :
un accord obtenu tard portait un lien mort avant la date annoncée.

## Décision du porteur

> la relance annonce la plus proche des deux dates, échéance du lien ou purge de l'annonce, et la durée de conservation ne change pas ; test : aucune relance n'annonce une date postérieure à la purge (ADR-0143, amendement du 2026-12-23)

## Contraintes strictes (métier)

- `purge_at` et la durée du lien ne bougent pas.
- Une seule définition de la date : texte, gabarit de Meta, aperçu, refus, prochaine relance.

## Delta à produire

- [x] `RadarClaimReminders::usableUntil()` et ses appelants ; la colonne de purge de la file « Accord reçu ».
- [x] Tests dans `RadarClaimReminderTest`.

## Critères d'acceptation

- [x] AC1 — Purge avant l'échéance du lien : le texte, le gabarit et l'aperçu donnent la date de purge.
- [x] AC2 — Plusieurs annonces : la première purge à venir.
- [x] AC3 — Date passée : 410 `radar.claim_reminder.expired`, même avant le passage de la purge.
- [x] AC4 — La prochaine relance possible n'est jamais annoncée après cette date, sur la fiche comme dans la file.

## Hors périmètre

- L'échéance du lien que la fiche et la file montrent à l'opérateur (`claim_expires_at` hors de l'aperçu) : elle reste
  celle du lien.
- Le message d'accord, qui ne donne aucune date.

## Notes d'implémentation

- Une annonce déjà échue ne compte pas tant qu'une autre reste à venir : elle partira au prochain passage de la purge.
  Si toutes sont échues, la date est passée et la relance se refuse.
- Une annonce déjà réclamée par code compte dans la date : la date annoncée peut être trop proche, jamais trop lointaine.
- Ablations, 1 rouge au moins chacune : purge ignorée ; annonce échue comptée ; refus jugé sur le lien seul ; gabarit de
  Meta au lien seul ; file sans la purge.
