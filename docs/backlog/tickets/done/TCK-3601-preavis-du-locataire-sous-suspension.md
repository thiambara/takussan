---
id: TCK-3601
title: "Le locataire donne et retire son préavis quand l'agence est suspendue"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-295"
tags: [back, bail, suspension, pistes]
---

## Objectif utilisateur

Le locataire d'une agence suspendue fait courir son préavis le jour où il le donne : la sanction de l'agence ne retarde pas son départ.

## Contexte

Réf : **P295.06** du fichier de pistes. ADR-0048, amendement du 2026-12-25, point 2.

## Décision du porteur

> le locataire donne et retire son préavis quand l'agence est `suspended` ; aucune autre écriture sur le bail ne s'ouvre ; tests : préavis sous suspension → 201 et date d'effet comptée de ce jour, retrait → 200, autre geste → 423 ; spec : ADR-0048 § 5, écrite ou amendée par la session

## Contraintes strictes (métier)

- Le locataire du bail seul : ni le personnel, ni le bailleur.
- Aucune autre écriture sur le bail ne s'ouvre.

## Delta à produire

- [x] `GestesDeLaPersonne` : les gestes par lesquels un tiers se désengage, lus par `EnsureAgencyWritable`.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Agence suspendue : le préavis du locataire → 201, date d'effet au plus tôt ce jour plus le préavis du bail ; le retrait → 200.
- [x] AC2 — Le préavis donné par un autre que le locataire, et toute autre écriture sur le bail → 423.

## Hors périmètre

- L'annulation d'une visite (P295.07) et d'une réservation (P295.04).

## Notes d'implémentation

- L'exception est nommée dans `GestesDeLaPersonne::resteOuvertSousSuspension()`, à part de `aTitrePersonnel()` : cette seconde règle sert aussi le profil perdu (409), que la décision ne touche pas.
- Le cas « locataire, préavis → 423 » de `GestesDeLaPersonneTest` disait l'ancienne règle : retiré.
- Ablation (le correctif absent) : le test du locataire rougit, 423 au lieu de 422 puis 201.
