---
id: TCK-3121
title: "Pas de relance de réclamation pour un annonceur qui a déjà réclamé toutes ses annonces"
status: done
phase: P2
family: full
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
tags: [api, front, radar, i18n, pistes, adr-0143]
---

## Objectif utilisateur

L'annonceur qui vient de réclamer ses annonces ne reçoit pas un message qui lui demande de le faire.

## Contexte

Réf : **P255.07** du fichier de pistes.

Une annonce réclamée reste `consented`, sans motif, jusqu'à ce que `PublishClaimedRadarListings` la publie : d'ordinaire
quelques minutes, au plus la fenêtre du job. Pendant ce temps, la relance restait permise.

## Décision du porteur (déléguée)

> refuser la relance par le code existant `radar.claim_reminder.nothing_to_claim`, à l'aperçu comme à l'envoi, quand toutes les annonces consenties et sans motif de l'annonceur sont déjà couvertes par une preuve `otp` (`RadarConsentCoverage::coveredByOtpOf()`) ; s'il en reste une non réclamée, la relance reste permise ; compléter le libellé de ce code, à l'API et au front, pour qu'il dise aussi le cas « il les a déjà réclamées » ; la file « Accord reçu » ne change pas

## Contraintes strictes (métier)

- L'envoi rejuge la règle sous le verrou de l'annonceur, comme les autres refus.
- Aucun texte wolof neuf : la clé `wo` porte le texte français.

## Delta à produire

- [x] `RadarClaimReminders::blocking()` : le refus.
- [x] Libellé de `nothing_to_claim` : `lang/{fr,en,wo}/errors.php` et `claimReminderNothing` du front.
- [x] Tests dans `RadarClaimReminderTest`.

## Critères d'acceptation

- [x] AC1 — Toutes les annonces réclamées par code : l'aperçu bloque sans texte ni lien, l'envoi rend 422
      `radar.claim_reminder.nothing_to_claim`, rien n'est écrit.
- [x] AC2 — Une annonce consentie non réclamée reste : la relance est permise.
- [x] AC3 — La file « Accord reçu » garde l'annonceur.

## Hors périmètre

- La file « Accord reçu » et le prochain geste de la fiche.

## Notes d'implémentation

- Une annonce avec motif (`stage_reason`, file « À reprendre ») ne compte pas comme « à réclamer » : elle ne rouvre
  pas la relance. Si la publication abandonne, c'est donc l'opérateur qui reprend l'annonce, pas l'annonceur.
- Ablations : règle retirée (code d'origine) → les 2 tests rouges ; motif ignoré → 1 rouge ; refus dès la première
  annonce réclamée, sans regarder s'il en reste → 1 rouge.
