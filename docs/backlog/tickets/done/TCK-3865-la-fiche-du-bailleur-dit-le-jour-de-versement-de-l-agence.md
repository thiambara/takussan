---
id: TCK-3865
title: "La fiche du bailleur dit à l'agence le jour de versement que le bailleur, lui, lit déjà"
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
    - "docs/features.md#14-location-longue-durée-baux"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-333--ce-que-lécran-ou-le-document-dit-dune-colonne-vide-face-à-ce-que-le-service-applique"
tags: [api, front, owners, payouts, pistes]
---

## Objectif utilisateur

L'agence lit sur la fiche d'un bailleur le jour où ses reversements partent, même quand ce jour vient de son propre réglage.

## Contexte

Réf : **P333.03** du fichier de pistes. Un mandat sans jour suit celui de l'agence : le bailleur le lisait avec sa provenance, la fiche de l'agence se taisait.

## Décision du porteur

> `GET /api/owners/{id}` rend, à côté du jour propre au mandat, le jour de versement résolu et sa source, par `PayoutDay` que lit déjà le bailleur ; la fiche écrit « le 10, réglage de l'agence » quand il vient de l'agence, le jour seul quand il vient du mandat, et rien si aucun des deux n'est réglé ; la modification du mandat continue de lire la valeur propre, vide comprise ; test : les deux routes rendent le même jour et la même source, mandat vide puis réglé ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `GET /api/owners/{id}` et la réponse du `PATCH` rendent `mandate.payout_rule` (`{day, source}`, source `mandate`, `agency` ou nulle). `mandate.payout_day` reste la valeur propre au mandat.

## Contraintes strictes (métier)

- Une seule résolution, `PayoutDay`.
- Le jour reste informatif : aucune préparation de reversement n'en dépend.

## Delta à produire

- [x] `PayoutDay::ofProfile()`, lu par `OwnerDirectory`.
- [x] Ligne « Versement » de la fiche.

## Critères d'acceptation

- [x] AC1 — Mandat vide puis réglé : la fiche et `GET /api/me/payout-methods` rendent le même jour et la même source.
- [x] AC2 — La fiche écrit « le 10, réglage de l'agence », le jour seul s'il vient du mandat, rien sinon.
- [x] AC3 — L'édition du mandat garde le champ vide.

## Hors périmètre

- `docs/features.md` § 1.4 nomme les lecteurs du jour résolu sans cette fiche : à reporter par `/sync-specs`.

## Notes d'implémentation

- Un bailleur invité n'a pas de compte : la résolution part du profil, pas de l'utilisateur.
- Ablations : jour de l'agence ignoré par l'API, le test des deux routes rougit ; provenance ignorée par le front, 2 rouges.
