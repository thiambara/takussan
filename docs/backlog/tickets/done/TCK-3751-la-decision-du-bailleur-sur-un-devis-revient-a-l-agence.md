---
id: TCK-3751
title: "La décision du bailleur sur un devis revient à l'agence"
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
    - "docs/features.md#18-maintenance--interventions"
  adr:
    - "docs/adr/0037-plafond-de-travaux-du-bailleur.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-321--gestes-que-seul-un-événement-du-fil-annonce"
tags: [back, front, maintenance, notifications, pistes]
---

## Objectif utilisateur

L'agence qui a soumis un devis au bailleur sait qu'il a répondu, et pourquoi il refuse.

## Contexte

Réf : **P321.06** du fichier de pistes. La décision d'un devis `awaiting_owner` ne prévenait que le prestataire.

## Décision du porteur

> quand le bailleur tranche un devis `awaiting_owner`, un avis aux destinataires de `MaintenanceParticipants::principals`, moins l'auteur du geste, comme pour un devis soumis ; il dit « le bailleur a approuvé » ou « a refusé », avec le motif du refus et sans montant ; rien de neuf quand l'agence décide seule, ni quand le bailleur approuve depuis `quote_submitted` ; tests : approbation, refus, et décision de l'agence seule ; textes en fr et en, le wolof portant le texte français

## Contrat de données

- Deux codes d'avis neufs : `maintenance_quote.approved_by_owner` et `maintenance_quote.rejected_by_owner` (ce dernier avec le motif), sous l'interrupteur `maintenance_status_changed`.

## Contraintes strictes (métier)

- Destinataires : `MaintenanceParticipants::principals`, moins l'auteur.
- Sans montant.
- Rien de neuf quand l'agence décide seule, ni quand le bailleur décide depuis `quote_submitted`.

## Delta à produire

- [x] `NotifyMaintenanceParticipants` : les deux causes, quand le devis attendait le bailleur.
- [x] Textes `fr`, `en` ; `wo` porte le texte français.
- [x] Tests : `MaintenanceOwnerApprovalThresholdTest`.

## Critères d'acceptation

- [x] AC1 — approuvé ou refusé par le bailleur depuis `awaiting_owner` : chaque membre de l'équipe a un avis, avec le motif en cas de refus ; le prestataire garde le sien ; le bailleur n'en a pas.
- [x] AC2 — décision de l'agence seule, ou du bailleur sur un devis non soumis à son accord : aucun avis neuf.

## Hors périmètre

- Le plafond de travaux et le circuit d'approbation.

## Notes d'implémentation

- En `awaiting_owner`, l'API n'admet que le bailleur comme décideur : l'état de départ suffit à dire qui a tranché.
- Ablation : sans la condition sur l'état de départ, les 4 cas de décision directe rougissent.
