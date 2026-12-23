---
id: TCK-3142
title: "La part rapprochée exclut les ignorés, le registre dit son plafond, délier vide la confiance"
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
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#41-bankstatementline-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-258--finances-et-rapprochement"
tags: [api, front, finances, rapprochement, pistes]
---

## Objectif utilisateur

L'admin lit une part rapprochée qui peut atteindre 100 %, et sait quand un total ne porte pas sur toutes les lignes.

## Contexte

Réf : **P258.08** du fichier de pistes, `validé` en partie (V7).

## Décision du porteur

validé — (1) la part rapprochée se calcule sans les paiements ignorés, et un mois qui n'a que des ignorés n'affiche pas de pourcentage mais leur nombre ; (2) le registre d'« Argent » affiche, quand `meta.truncated` est vrai, le même avis de plafond que `PaymentsHistoryTable` ; (4) délier une ligne vide son `match_confidence` ; aucun montant ni total ne change ; reste : (3) V1, la ligne de banque encore proposée d'un paiement ignoré, au porteur

## Reste à faire

(3) V1, la ligne de banque encore proposée d'un paiement ignoré, au porteur

## Contraintes strictes (métier)

- Le compte du mois (`payments_total`) reste celui de l'API, ignorés compris.

## Delta à produire

- [x] « Reste à rapprocher » : la part et la jauge portent sur les paiements non ignorés ; un mois aux seuls ignorés dit
  leur nombre, sans jauge.
- [x] Registre d'« Argent » : l'avis de plafond, à côté du compte, au téléphone comme au bureau.
- [x] `ReconciliationManager::unmatch` vide `match_confidence`.

## Critères d'acceptation

- [x] AC1 — 6 rapprochés, 2 à rapprocher, 2 ignorés : « 10 paiements · 75 % déjà rapprochés ».
- [x] AC2 — 2 ignorés et rien d'autre : « 2 paiements ignorés », ni pourcentage ni jauge.
- [x] AC3 — `meta.truncated` : « (plafond 5000) » une fois, dans les quatre places du registre ; rien sinon.
- [x] AC4 — Ligne confirmée à 95 puis déliée : `match_confidence` nul.

## Hors périmètre

- « Ignorer » une ligne confirmée (`ReconciliationManager::ignore`) garde aussi sa confiance : la décision ne vise que
  « délier ».

## Notes d'implémentation

- Une seule clé neuve, `reste.compteurs.phraseIgnores` ; en `wo`, le texte français (wolof en pause). L'avis de plafond
  reprend `payments.history.table.cap`.
- La bande des totaux n'existe ni sous un statut ni sous le point du mois : l'avis y est une ligne à part, avec le compte.
- Ablations : part sur le total → 2 rouges ; avis retiré → 4 ; confiance gardée → 1.
