---
id: TCK-3625
title: "Un brouillon de facture à échéance passée ne s'envoie qu'avec une nouvelle échéance"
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
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#25-invoice-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-299--balayages-qui-jugent-une-ligne-sur-une-date-posée-trop-tôt"
tags: [back, front, factures, pistes]
---

## Objectif utilisateur

Le client ne reçoit pas de relance le lendemain du jour où sa facture lui est envoyée.

## Contexte

Réf : **P299.08** du fichier de pistes, `validé` par le porteur. L'échéance se saisit sur le brouillon et l'envoi ne la relisait pas : un brouillon du 1er décembre à échéance du 10, envoyé le 14, était relancé et passait `overdue` le 15.

## Décision du porteur

> l'envoi d'une facture dont l'échéance est passée est refusé (422, code propre), et l'écran demande une nouvelle échéance avant d'envoyer ; les factures déjà émises ne changent pas ; tests : échéance passée → refus et aucun avis, nouvelle date → envoyée, échéance du jour → acceptée

## Delta à produire

- [x] `InvoiceService::send()` : 422 `invoice.due_date_passed` sous verrou quand l'échéance est avant aujourd'hui ; `POST /api/invoices/{invoice}/send` accepte `due_date`, du jour ou plus tard, jamais avant l'émission (`SendInvoiceRequest`).
- [x] `InvoiceDetailDialog` : dit que l'échéance est passée et demande la nouvelle ; « Envoyer » attend cette date.
- [x] Tests : `InvoiceGestesTest`, `InvoiceDetailDialog.echeance-passee.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Échéance passée : refus, la facture reste brouillon, aucun avis le lendemain.
- [x] AC2 — Nouvelle échéance : la facture part avec elle, aucune relance le lendemain.
- [x] AC3 — Échéance du jour, ou absente : envoyée sans rien demander.
- [x] AC4 — La nouvelle échéance ne peut être ni passée ni antérieure à la date d'émission.
- [x] AC5 — À l'écran, la date choisie pour une facture ne sert pas à la suivante.

## Hors périmètre

- Les factures déjà émises, et `mark-paid` sur un brouillon : inchangés.
- Une échéance fournie remplace celle du brouillon même si celle-ci n'est pas passée ; l'écran ne le propose pas.

## Notes d'implémentation

- `abilities.send` reste vrai sur un brouillon échu : le geste existe, il demande une date.
- Le texte `wo` neuf est le texte français.
- Ablations : refus retiré, 1 rouge ; échéance du jour refusée, 1 ; à l'écran, bouton non bloqué, 2 ; date non liée à sa facture, 1.
