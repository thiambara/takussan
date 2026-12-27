---
id: TCK-3758
title: "L'agence émet depuis la fiche du bail les loyers des mois signalés sans loyer"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-324--bail-enregistré-ou-signé-après-son-début-vu-par-ce-qui-lit-ses-loyers-échus"
tags: [back, front, bail, echeancier, pistes]
---

## Objectif utilisateur

L'agence avisée de mois sans loyer peut demander ceux qui sont dus, au lieu de lire une consigne que l'API refuse.

## Contexte

Réf : **P324.02** du fichier de pistes. L'avis `lease.schedule_gap` demandait de saisir les loyers manquants ; `POST /api/leases/{id}/payments` refuse le type `rent`, et l'échéancier ne se génère qu'une fois. Règle : ADR-0152 § 5.

## Décision du porteur

> depuis la fiche du bail, l'agence émet les loyers des seuls mois signalés qu'elle choisit, au loyer en vigueur ce mois-là, sous le verrou du bail et une fois par mois ; `store` reste fermé aux loyers ; un mois déclaré réglé (P324.01) n'est jamais signalé ; tests : mois signalé → émis une seule fois, au loyer d'alors ; mois non signalé → refus ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0152, écrite par la session

## Contrat de données

- `POST /api/leases/{id}/missing-rents`, `{ months: ["AAAA-MM", …] }` → `{ data: { payments_created } }`. Mois non signalé ou déjà émis : 422 `lease.month_not_missing`, et rien ne s'écrit.
- Détail du bail : `abilities.issue_missing_rents` et `missing_rent_months`.

## Contraintes strictes (métier)

- Un mois couvert par un loyer, même annulé ou supprimé, ne se réémet pas.
- L'échéance est due le jour où elle est demandée, comme celle du mois courant que la tâche écrit en retard (TCK-3627).

## Delta à produire

- [x] `LoyersManquants` lit les mois signalés et les émet sous le verrou du bail.
- [x] Le geste « Émettre des loyers manquants » sur la fiche ; l'avis y renvoie.

## Critères d'acceptation

- [x] AC1 — Mois signalé : émis une seule fois, au loyer en vigueur ce mois-là.
- [x] AC2 — Mois non signalé, ou lot qui en contient un : refus, rien d'écrit ; `store` refuse toujours le type loyer.
- [x] AC3 — Mois déclaré réglé avant Takussan : ni signalé, ni émis.

## Hors périmètre

- Les charges mensuelles suivent le loyer au montant d'aujourd'hui : aucune trace ne garde leur ancien montant.

## Notes d'implémentation

- Ablations : loyer actuel au lieu du loyer d'alors → 1 rouge ; refus d'un mois non signalé retiré → 2 rouges.
- Le locataire reçoit un seul avis par émission (`AvisDEcheancierTardif`), quel que soit le nombre de mois.
