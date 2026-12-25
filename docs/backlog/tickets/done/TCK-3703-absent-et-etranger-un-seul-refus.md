---
id: TCK-3703
title: "Tâche, référent et facture : un identifiant absent reçoit le refus d'un identifiant étranger"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
  models:
    - "docs/models-spec.md#25-invoice-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-309--champs-décriture-qui-nomment-un-objet-que-lauteur-ne-lit-pas"
tags: [back, crm, facturation, authorization, pistes]
---

## Objectif utilisateur

Réassigner une tâche, désigner un référent ou facturer un client ne dit plus si un compte ou une fiche existe ailleurs.

## Contexte

Réf : **P309.06** du fichier de pistes.

## Décision du porteur

> la tâche et le référent perdent leurs règles `exists` et gardent `integer`, de sorte qu'un identifiant absent et un identifiant étranger rendent le même refus ; pour la facture, le 403 de TCK-3474 vaut aussi pour un client inconnu ; tests : absent et étranger → même statut et même corps, pour les trois gestes

## Contrat de données

`PUT /api/tasks/{id}`, `assigned_to_id` : compte absent → 422 `task.assignee_not_staff`.

`POST /api/customers/{id}/primary-contact`, `user_id` : compte absent → 422, un seul message.

`POST /api/invoices`, `customer_id` : client inconnu ou supprimé → 403, au lieu de 422.

## Contraintes strictes (métier)

- Le type reste jugé : une valeur non entière rend 422 sur le champ.
- ADR-0031, amendement du 2026-12-24, point 1 : le 403 de la facture vient de TCK-3474.

## Delta à produire

- [x] `UpdateTaskRequest`, `SetPrimaryContactCustomerRequest`, `StoreInvoiceRequest` : `exists` retiré, `integer` gardé.
- [x] `InvoiceController::store` : client introuvable → 403.
- [x] Tests : `TaskExistenceOracleTest`, `PrimaryContactScopeTest`, `InvoiceUnreadableCustomerTest`.

## Critères d'acceptation

- [x] AC1 — Pour les trois gestes : absent et étranger rendent le même statut et le même corps.
- [x] AC2 — Facture : un client supprimé rend aussi ce 403.
- [x] AC3 — `abc` rend 422 sur le champ, pour la tâche et la facture.

## Hors périmètre

- Les autres règles `exists` de l'API.

## Notes d'implémentation

- `ExistsLigneSupprimeeTest` attendait 422 pour le client supprimé d'une facture (TCK-1336) : le cas en sort, la décision du porteur le remplace par le 403.
- `ExistsSurTableASuppressionDouceTest` : deux exceptions, devenues sans objet, retirées.
- Ablation : chaque `exists` remis, un par un → 1 rouge à chaque fois.
