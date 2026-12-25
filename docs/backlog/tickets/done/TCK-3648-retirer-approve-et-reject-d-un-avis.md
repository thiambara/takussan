---
id: TCK-3648
title: "Un avis se tranche par une seule route, sous verrou et avec un motif"
status: done
phase: P2
family: technique
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#111-avis--réputation"
  models:
    - "docs/models-spec.md#11-review"
  adr:
    - "docs/adr/0043-avis-cible-eligibilite-moderation-et-verrou-plateforme.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-310--un-même-geste-servi-par-deux-routes"
tags: [back, avis, moderation, pistes]
---

## Objectif utilisateur

L'agence sait qui a refusé un avis et pourquoi : aucune route ne refuse plus sans motif ni auteur.

## Contexte

Réf : **P310.08** du fichier de pistes. `POST /api/reviews/{r}/approve` et `…/reject` appelaient le service sans verrou ; `reject` rendait 200 sans motif et sans rien écrire dans `metadata`, alors que l'ADR-0043 § 7 exige un code de motif. Aucun écran ne les appelle : `moderate` et `moderate-batch` couvrent les deux décisions.

## Delta à produire

- [x] Retirer les routes `reviews.approve` et `reviews.reject`, leurs méthodes de contrôleur et leurs lignes de `ProtectedActions`.
- [x] Passer leurs tests sur `moderate`, avec un motif pour le refus.
- [x] Les deux routes dans `RETIREES` de `RoutesEnDoubleRetireesTest`.

## Critères d'acceptation

- [x] AC1 — Ni `approve` ni `reject` n'est servie ; `moderate`, `moderate-batch` et `reply` le restent.
- [x] AC2 — Un refus garde son auteur et son motif.
- [x] AC3 — Le cloisonnement d'agence et le second facteur de la plateforme, éprouvés sur les deux routes, le restent sur `moderate`.

## Hors périmètre

- Journaliser un refus motivé, que `moderate` garde dans `metadata` seulement.

## Notes d'implémentation

- Les méthodes `approve()` et `reject()` du service restent : `moderate()` et le lot les appellent.
- Le rouge avant retrait vient de `RoutesEnDoubleRetireesTest`, qui interroge le routeur ; remettre une route le refait rougir.
- Trois assertions de `ReviewModerationScopeTest` doublaient, sur les routes retirées, la même assertion sur `moderate` : elles sont parties.
- Les ADR-0043 (§ 4) et ADR-0144 (§ 5) nomment encore les routes retirées.
