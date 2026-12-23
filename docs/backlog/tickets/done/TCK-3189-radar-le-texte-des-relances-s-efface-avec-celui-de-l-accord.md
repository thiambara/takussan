---
id: TCK-3189
title: "Radar : le texte des relances de réclamation s'efface avec celui du message d'accord"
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

Un annonceur purgé ne laisse derrière lui aucun texte portant son lien personnel.

## Contexte

Réf : **P255.08** du fichier de pistes, reste de TCK-3123.

`RadarPurger` vidait le texte du message d'accord, jamais celui des relances de réclamation (`radar_claim_reminders.message`),
qui porte le même lien.

## Décision du porteur

> le reste de TCK-3123 : le texte des relances de réclamation s'efface au même moment que celui du message d'accord ; test : après le passage qui vide l'accord, aucune relance de l'annonceur ne garde son texte

## Contraintes strictes (métier)

- Les lignes de relance restent : elles portent le compte et les dates.
- La purge d'un seul annonceur ne touche pas aux relances des autres.

## Delta à produire

- [x] `RadarPurger::eraseClaimReminders()` et son compteur `claim_reminders`.
- [x] Tests dans `RadarPurgeTest`.

## Critères d'acceptation

- [x] AC1 — Le passage qui vide le message d'accord vide le texte de ses relances.
- [x] AC2 — Les relances d'un message vidé avant ce ticket sont rattrapées au passage suivant.
- [x] AC3 — Un message encore gardé garde le texte de ses relances ; un autre annonceur n'est pas touché.

## Hors périmètre

- Le moment où le message d'accord se vide : inchangé.

## Notes d'implémentation

- Jugé sur le message vide et non sur le passage : aucune migration de rattrapage.
- Ablations, 1 rouge au moins chacune : relances non vidées ; message non jugé ; annonceur ignoré.
