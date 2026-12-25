---
id: TCK-3698
title: "Retirer `POST /api/leases/{lease}/terminate` : un bail se résilie par la résiliation anticipée formelle"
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
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#14-lease"
  adr:
    - "docs/adr/0042-preuve-de-consentement-a-la-signature-du-bail.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-310--un-même-geste-servi-par-deux-routes"
tags: [back, bail, resiliation, autorisation, pistes]
---

## Objectif utilisateur

Le locataire et le bailleur ne voient jamais leur bail prendre fin sans préavis ni avis, et l'agent à qui l'agence a retiré `leases.terminate` ne peut pas résilier par une autre porte.

## Contexte

Réf : **P310.07** du fichier de pistes. La route immédiate ne jugeait que `update` du bail, écrivait l'indemnité et n'avertissait personne. Aucun écran ne l'appelle.

## Décision du porteur

> la route `POST /api/leases/{l}/terminate` et `LeaseService::terminate` sont retirés, sans appelant ; la résiliation anticipée formelle reste la seule voie ; tests : la route n'existe plus, le départ anticipé est inchangé ; spec : ADR-0042, amendée par la session

## Delta à produire

- [x] Retirer la route, `LeaseController::terminate`, `TerminateLeaseRequest`, `LeaseService::terminate`, sa ligne de `ProtectedActions` et les codes `lease.cannot_terminate` et `lease_cannot_terminate`, sans autre lecteur.
- [x] `RoutesEnDoubleRetireesTest` : la ligne du retrait, et les trois routes de `early-termination` parmi celles qui restent.
- [x] Les règles que les tests jugeaient par cette route se jugent par la voie formelle : indemnité figée, ligne verrouillée, échéances et caution annulées à la sortie, second facteur.

## Critères d'acceptation

- [x] La requête n'est plus servie.
- [x] Demander, annuler et confirmer un départ anticipé sont inchangés.

## Hors périmètre

- Un bail `pending_signature` jamais signé : la route retirée était le seul geste de l'API qui le fermait, mais aucun écran ne l'appelait. La voie formelle n'accepte que `active` et `expired`. L'impasse existait donc déjà à l'écran.

## Notes d'implémentation

- Une vente `active` se libère par la voie formelle, sans indemnité mais après le préavis (30 jours par défaut) : `UneSeuleVenteParBienTest` suit ce parcours.
- Un paiement en ligne ouvert sur la caution ne la protège de l'annulation que s'il est récent : le test l'ouvre le jour de la sortie, et non le jour de la demande.
- Ablation : route encore servie → `RoutesEnDoubleRetireesTest` rouge ; retirée → vert.
