---
id: TCK-3728
title: "L'argent qu'une agence doit à un tiers retient l'effacement de son dernier administrateur, et ce tiers est nommé"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3726]
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#28-payout-"
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-318--agence-fermée-par-leffacement-de-son-dernier-administrateur-avec-des-dossiers-en-cours"
tags: [back, front, account, payout, agency, pistes]
---

## Objectif utilisateur

Le bailleur dont l'agence détient le loyer le reçoit avant que cette agence ferme avec le compte de son dernier administrateur.

## Contexte

Réf : **P318.02** du fichier de pistes. Les obligations ne regardaient que ce que le compte doit ou attend. L'agence fermée, plus personne ne pouvait préparer le reversement du bailleur, et l'effacement de celui-ci était retenu à son tour. La règle est au point 3 de l'amendement du 2026-12-25 de l'ADR-0048.

## Décision du porteur

> la demande d'effacement est retenue tant que l'agence qui fermerait avec le compte doit une pièce à un tiers, nommé dans l'obligation ; jugé à la demande, l'exécution ne la retarde pas ; tests : bailleur tiers non reversé → 422 qui le nomme ; reversé → accepté ; somme due au compte lui-même → P318.01 ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0048, amendée par la session

## Contrat de données

Deux types neufs dans la liste `obligations` du 422 : `third_party_payout_due` (`id` = le tiers) et `third_party_payout` (`id` = le reversement, avec sa `reference`). Le libellé nomme le tiers.

## Contraintes strictes (métier)

- L'agence jugée est celle que l'exécution fermerait (`ErasedAgencyAdmin::closing()`).
- Jugé à la demande seulement : l'exécution n'est jamais retardée.
- Textes en `fr` et `en` ; `wo` porte le texte français.

## Delta à produire

- [x] `PiecesNonReversees::creanciers()`.
- [x] `AccountDeletionService::argentDuAuxTiers()`, lu par `collectOpenObligations()`.
- [x] Libellés d'`account.deletion.obligations` dans les trois langues.
- [x] Front : les deux types, et une clé de liste qui ne se répète pas quand deux agences doivent au même tiers.
- [x] Tests : `EffacementEtArgentDeLAgenceTest`.

## Critères d'acceptation

- [x] AC1 — Bailleur tiers non reversé, loyer ou séjour : 422 qui le nomme.
- [x] AC2 — Reversé : demande acceptée.
- [x] AC3 — Reversement préparé et pas encore versé : 422 qui nomme le bénéficiaire, locataire d'une caution compris.
- [x] AC4 — Agence qui garde un administrateur, ou suspendue : rien.
- [x] AC5 — Somme encaissée pendant le délai : l'exécution a lieu.

## Hors périmètre

- Un geste de la plateforme pour solder une agence déjà fermée.
- Une facture de prestataire validée et qu'aucun reversement ne porte encore : elle ne retient rien.

## Notes d'implémentation

- Hypothèse : un reversement préparé et pas encore versé compte comme dû (« l'argent dû à un tiers retient la demande », ADR-0048).
- Hypothèse : dans un espace `individual`, une pièce au nom d'un tiers ne retient rien. `BeneficiaireDuReversement::verifierPour()` y refuse tout reversement à un tiers : l'hôte serait retenu sans aucun geste pour s'en libérer.
- Les créanciers se lisent en requêtes groupées : le registre des demandes de droits recompte les obligations par ligne.
- Ablations : règle absente → AC1 et AC3 rouges (202 au lieu de 422) ; exception de l'espace individuel retirée → son test rouge.
