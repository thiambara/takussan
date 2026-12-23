---
id: TCK-3320
title: "Un webhook reçu pendant une maintenance se traite, ou s'écrit au journal pour être rejoué"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-276--gardes-tenues-par-une-liste-de-chemins-écrite-à-la-main"
tags: [back, front, maintenance, webhooks, paiements, pistes]
---

## Objectif utilisateur

Que le paiement confirmé par le fournisseur pendant une fenêtre de maintenance ne se perde pas sans trace.

## Contexte

Réf : **P276.05** du fichier de pistes. La fenêtre refusait `api/webhooks/*` avant le journal des webhooks : ni échéance soldée, ni ligne à rejouer.

## Décision du porteur

« en lecture seule, `api/webhooks/*` des fournisseurs passe et se traite comme d'ordinaire ; en arrêt complet, l'appel est refusé en 503 mais écrit au journal des webhooks, marqué refusé pour maintenance, pour être rejoué par le geste existant une fois la fenêtre levée ; un nouvel essai du fournisseur et un rejeu du même appel ne soldent qu'une fois ; tests, par mode : webhook signé → échéance soldée, ou 503 et ligne rejouable, puis rejeu → soldée une seule fois, signature fausse toujours refusée »

## Delta à produire

- [x] `MaintenanceService::shouldBlock()` : en lecture seule, `api/webhooks/*` passe.
- [x] `MaintenanceMode` : en arrêt complet, un webhook journalisé avance, marqué à refuser.
- [x] `WebhookJournal::authenticated()` : l'appel marqué est gardé entier, puis refusé (503 `maintenance.in_progress`). La ligne se ferme `failed`, donc rejouable par la règle existante. Aucune migration.
- [x] `PaymentGatewayService::handleWebhook()` annote l'identifiant avant d'authentifier au journal : la ligne refusée dit quel paiement elle porte.
- [x] Console : « Refusée pendant une maintenance, à rejouer » au lieu de « Erreur au traitement ».

## Critères d'acceptation

- [x] AC1 — Lecture seule : webhook signé → 200, échéance soldée ; une écriture ordinaire reste refusée.
- [x] AC2 — Arrêt complet : 503, échéance inchangée, ligne `failed` rejouable ; fenêtre levée, le rejeu solde.
- [x] AC3 — Rejeu puis nouvel essai du fournisseur, et l'inverse : un seul événement au paiement.
- [x] AC4 — Signature fausse : 401, ligne `rejected` sans corps, jamais rejouable, dans les deux modes.

## Hors périmètre

- `POST /lemon-squeezy/webhook` : hors du groupe `api`, la fenêtre ne l'a jamais touché.
- Le webhook du Radar : son corps n'est jamais gardé (ADR-0081), sa ligne refusée ne se rejoue pas. Meta réessaie sur le 503.

## Notes d'implémentation

- Refuser plus tôt aurait obligé à garder le corps d'un appel non authentifié (exclu par VERIF-602 M4), et le rejeu d'un accusé SMS, qui ne porte pas de signature, aurait contourné son jeton.
- Une ligne `failed` déclenche l'alerte `webhook_processing_failed` (TCK-606) : gardé, elle rappelle qu'il y a des appels à rejouer.
- Le rejeu pendant l'arrêt complet n'est pas bloqué : `api/admin/*` échappe à la fenêtre, et c'est un geste délibéré du super-admin.
- Ablation : quatre mutants (lecture seule fermée, arrêt complet traité, refus avant le journal, appel sans journal ouvert) → rouges.
