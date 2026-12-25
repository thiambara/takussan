---
id: TCK-3783
title: "Un bien archivé ne reçoit plus de contrat, un bien vendu plus de location"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-327--bien-vendu-archivé-ou-indisponible-avec-des-engagements-ouverts"
tags: [api, front, leases, pistes]
---

## Objectif utilisateur

Une agence ne conclut plus par mégarde un contrat sur un bien sorti de la vente ou de la location.

## Contexte

Réf : **P327.09** du fichier de pistes. La règle n'existait que dans le choix du bien du formulaire de bail (TCK-776, TCK-3604). Critère accordé : V7.

## Décision du porteur

> sur un bien `archived`, location comme vente, et pour une location sur un bien `sold`, la création d'un contrat est refusée, et un brouillon ne s'envoie plus en signature, ne se signe plus sur papier et ne s'active plus, par un code propre que la fiche du bail dit, `abilities.request_signature` compris ; un contrat déjà en signature va à son terme ; la vente sur un bien `sold` et le renouvellement d'une location passent ; tests : chaque geste sur un brouillon → refus ; contrat déjà en signature → activé ; vente sur un bien `sold` → acceptée ; textes en `fr` et `en`, texte français en `wo`

## Hypothèses (mode sans humain)

- Un seul code, `lease.property_closed`, pour les deux cas : la sortie est la même, remettre le bien en ligne.
- « Créer le bail » d'une candidature acceptée suit la règle (`abilities.create_lease`) : un geste offert ne mène pas à un refus (ADR-0139).
- L'aperçu du contrat refuse comme la création, dont il rejoue les contrôles.

## Delta attendu

- [x] API : `GestesDuBail::bienFerme()` et `refusDeConclure()`, lus par `LeaseService` (création, activation), `LeaseSignatureService` (envoi) et `LeaseResource` (`abilities.request_signature`, `can_request_signature`, `can_activate_on_paper`, `conclusion_refusal`).
- [x] Front : le panneau de signature dit pourquoi le brouillon ne se conclut pas.

## Critères d'acceptation

- [x] Chaque geste sur un brouillon → 422 `lease.property_closed`, rien d'écrit.
- [x] Contrat déjà en signature → activé.
- [x] Vente sur un bien `sold` → acceptée.
- [x] Renouvellement → passe.

## Hors périmètre

- Un bien `unavailable`, `under_maintenance` ou `rented` ne change rien.

## Notes d'implémentation

- La création et l'envoi se rejugent sous le verrou du bien : il a pu être archivé pendant le rendu du contrat.
- La voie papier n'a pas de garde propre : son activation, dans la même transaction, refuse et annule tout. Une garde de plus restait verte à l'ablation, elle est retirée.
