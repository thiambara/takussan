---
id: TCK-3486
title: "Un loyer payé dans le délai ne prend plus de pénalité quand la maintenance refuse sa confirmation"
status: done
phase: P0
family: bug
estimate: M
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#15-leasepayment-"
    - "docs/models-spec.md#60-maintenancewindow-"
  adr:
    - "docs/adr/0147-une-fenetre-de-maintenance-ne-fait-perdre-ni-delai-ni-argent.md"
    - "docs/adr/0051-lien-porteur-de-paiement-et-journal-des-webhooks.md"
    - "docs/adr/0046-un-webhook-de-paiement-par-integration.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-294--ce-qui-continue-pendant-une-fenêtre-de-maintenance"
tags: [back, baux, paiements, webhooks, maintenance, pistes, adr-0147]
---

## Objectif utilisateur

Le locataire qui a payé avant la fin de sa grâce ne doit rien de plus, même si la plateforme était arrêtée quand son paiement a été confirmé.

## Contexte

Réf : **P294.01** du fichier de pistes, 🔴, `validé`. Critère accordé : V1 (le correctif décide si une pénalité est due). ADR-0147, points 1 et 3, déjà écrit par la session.

Avant correctif : checkout ouvert le 5 à 21 h 55, appel de Wave refusé à 22 h 15, pénalité de 7 500 à 02:00, encore due après le rejeu.

## Décision du porteur

> pénalités et relances ne passent pas pendant une fenêtre `read_only` ou `down`, ni, pour l'échéance visée, tant qu'un webhook de paiement refusé pour maintenance attend son rejeu ; la tâche rattrape au passage suivant ; une pénalité déjà posée ne se retire pas d'office ; tests : la séquence du constat → loyer `paid`, aucune pénalité ; webhook en attente d'un autre loyer → pénalité posée ; livré avec P294.05 ; spec : ADR-0147, écrite ou amendée par la session

## Delta à produire

- [x] `ApplyLateFeesJob` et `SendLeasePaymentReminders` : passage sauté tant que `TempsDeMaintenance::fenetreOuverte()`.
- [x] `App\Services\Webhooks\PaiementsEnAttenteDeRejeu` : les échéances que le rejeu solderait, écartées des deux tâches.
- [x] `PaymentGatewayService::payablesDesignesPar()` : le rapprochement d'un événement, sans l'appliquer.
- [x] Test : `LoyerPayeAvantLaPenaliteTest`.

## Critères d'acceptation

- [x] AC1 — La séquence du constat, rejouée deux jours après la fin de la fenêtre : loyer `paid`, aucune pénalité, aucune relance.
- [x] AC2 — L'appel refusé ne protège que l'échéance qu'il paie : une autre échéance du même bail prend sa pénalité et sa relance.
- [x] AC3 — Seul un paiement refusé pour maintenance protège : un échec de paiement, ou un appel tombé pour une autre raison, ne protège rien.
- [x] AC4 — En `read_only` et en `down`, sans paiement, ni pénalité ni relance pendant la fenêtre ; les deux au passage suivant dû.
- [x] AC5 — Une commande Lemon Squeezy, reliée par `custom_data` et non par son numéro, protège aussi son échéance.

## Hors périmètre

- Retirer une pénalité déjà posée, et `paid_at`, qui reste l'heure du rejeu.
- `POST /lemon-squeezy/webhook` : hors du groupe `api`, la fenêtre ne l'a jamais refusé.

## Notes d'implémentation

- L'échéance se trouve par le rapprochement même du rejeu, autorité comprise (ADR-0046) : l'appel d'une agence ne protège pas l'échéance d'une autre.
- Une ligne que personne ne rejoue protège sans limite de durée, comme le veut la décision. L'échec d'un webhook est déjà signalé à l'exploitation (`WebhookProcessingFailed`).
- Un jalon de relance manqué de plus de trois jours reste perdu (`CATCH_UP_DAYS`).
- Ablation : fenêtre ignorée par les pénalités, 2 rouges ; par les relances, 2 ; échéances protégées oubliées des pénalités, 3 ; des relances, 1 ; tout type d'événement protège, 1 ; tout code d'erreur protège, 1 ; `custom_data` ignoré, 1.
