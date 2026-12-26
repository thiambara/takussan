---
id: TCK-4031
title: "Le bailleur choisit, pour son bail, le client de la demande qu'il a convertie"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-341--états-posés-par-les-tests-quaucune-route-ne-donne"
tags: [back, baux, crm, pistes]
---

## Objectif utilisateur

Le bailleur qui a converti une demande en client retrouve ce client en créant son bail.

## Contexte

Réf : **P341.03** du fichier de pistes. Mesuré : la conversion rend 201, `tenant-options` reste vide, et `POST /api/leases` accepte pourtant ce client.

## Décision du porteur

`ClientCite::duBailleur()` ajoute les fiches de l'agence du bien rattachées à une demande de contact que ce bailleur a convertie lui-même (`added_by_id`), sous son nom seul ; la liste et la création gardent la même méthode ; aucun accès de plus au CRM ; amendement d'ADR-0031 ; tests : demande convertie par lui → proposée et acceptée au bail ; convertie par un autre, ou fiche d'une autre agence → ni proposée ni acceptée

## Contraintes strictes

- Le nom et le compte seuls sortent, comme avant : la liste n'ouvre aucune fiche.
- La liste et la création lisent la même méthode, `ClientCite::duBailleur()`.

## Delta à produire

- [x] `ClientCite::duBailleur()` ajoute les fiches de l'agence du bien créées par ce bailleur (`added_by_id`) et rattachées à une demande de contact.
- [x] L'amendement d'ADR-0031 est déjà écrit (2026-12-26).

## Critères d'acceptation

- [x] AC1 — demande convertie par lui, par la route → proposée, et acceptée au bail (201).
- [x] AC2 — convertie par un agent, ou fiche d'une autre agence → ni proposée ni acceptée (403).
- [x] AC3 — une fiche à son nom sans demande n'est pas proposée.

## Hors périmètre

- Le texte de la liste vide (`ownerNoTenants`) dit encore « vos réservations et vos baux » : la décision ne donne pas de texte neuf.

## Notes d'implémentation

- Ablation : sans la branche ajoutée, `test_le_bailleur_choisit_le_client_de_la_demande_qu_il_a_convertie` rend une liste vide.
