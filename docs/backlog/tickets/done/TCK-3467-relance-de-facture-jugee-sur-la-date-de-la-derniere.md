---
id: TCK-3467
title: "Changer la liste des relances ne prive plus une facture déjà relancée de la suivante"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#25-invoice-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-283--réglage-dargent-dune-agence-changé-alors-que-des-pièces-sont-ouvertes"
tags: [back, factures, relances, pistes]
---

## Objectif utilisateur

L'équipe qui change la liste des relances voit la nouvelle liste s'appliquer aux factures déjà relancées, comme l'écran l'annonce.

## Contexte

Réf : **P283.05** du fichier de pistes, `validé`. Critère accordé : V7 (nombre de relances reçues par un client). `OverdueReminderService` comparait le nombre de relances déjà parties, compté sous l'ancienne liste, au nombre et au rang des jalons de la liste du jour.

## Décision du porteur

> un jalon se juge sur la date de la dernière relance, sans comparer des rangs de deux listes ; le « cap dur » de TCK-092 est levé ; au plus un envoi par jalon et un par jour ; tests : relances aux jours 3 et 7, liste réduite à 30 → une au jour 30, une seule ; liste inchangée → mêmes envois qu'aujourd'hui ; liste allongée → jamais deux le même jour ; `test_caps_at_total_offset_count` est retourné, sur cette décision

## Contrat de données

- Aucune route, forme ni migration. `invoices.reminders_sent_count` reste compté, et ne décide plus de rien.

## Delta à produire

- [x] `OverdueReminderService::processOne()` ne compare plus ni nombre ni rang.
- [x] Tests : `OverdueReminderServiceTest`.

## Critères d'acceptation

- [x] AC1 — Relances aux jours 3 et 7, liste réduite à 30 au jour 8 : une relance au jour 30, une seule.
- [x] AC2 — Liste inchangée : 3, 7, 15.
- [x] AC3 — Liste allongée, jalons serrés : jamais deux relances le même jour.
- [x] AC4 — Un compteur déjà au nombre de jalons ne retient plus la relance.

## Hors périmètre

- Un écart minimal entre deux relances : la décision n'en pose pas.

## Notes d'implémentation

- `test_caps_at_total_offset_count` est retourné en `test_a_reminder_count_from_another_list_does_not_silence_the_invoice`.
- Ablation du jugement par la date → 7 rouges sur 18. Ablation de la garde « déjà relancée aujourd'hui » → aucun rouge : un jalon n'est jamais postérieur au jour courant, la garde par la date la contient donc. Elle existait déjà et reste en place.
