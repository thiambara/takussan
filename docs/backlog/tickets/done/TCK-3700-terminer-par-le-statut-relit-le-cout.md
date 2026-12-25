---
id: TCK-3700
title: "Terminer une intervention par `status` relit le coût contre le plafond du bailleur, comme `complete`"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  adr:
    - "docs/adr/0037-plafond-de-travaux-du-bailleur.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-310--un-même-geste-servi-par-deux-routes"
tags: [back, maintenance, plafond, facture, pistes]
---

## Objectif utilisateur

Le bailleur qui a posé un plafond de travaux ne se voit pas facturer une intervention qui le dépasse sans son accord, quelle que soit la route qui la termine.

## Contexte

Réf : **P310.09** du fichier de pistes. `PUT /api/maintenance-requests/{id}/complete` rejuge le coût déjà inscrit ; `PUT …/status` vers `completed` ne le lisait pas, et la facture du prestataire naissait à ce montant.

## Décision du porteur

> `transition` vers `completed` relit le coût contre le plafond du bailleur et rend le refus que `complete` rend déjà ; la route reste ; tests : coût au-delà du plafond → même refus par les deux chemins, aucune facture née ; en deçà → inchangé

## Delta à produire

- [x] `MaintenanceRequestService::transition` : vers `completed`, avec un acteur, la même relecture que `complete`, sur la ligne verrouillée.

## Critères d'acceptation

- [x] Coût au-delà du plafond, sans accord du bailleur : 422 `maintenance.actual_cost_needs_owner` par les deux routes, pour l'agent et le prestataire ; l'intervention reste `in_progress`, aucune facture.
- [x] Le bailleur termine lui-même au coût inscrit.
- [x] Au plafond ou en deçà : l'intervention se termine et la facture naît.

## Notes d'implémentation

- Parcours du test : l'agent inscrit 200 000 quand le bailleur n'a pas de plafond, puis le plafond de 50 000 est posé.
- Ablation (état avant correctif) : sans la relecture → `MaintenanceActualCostTest` rouge (« agent, status » : 200 au lieu de 422) ; avec elle → vert.
