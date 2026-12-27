---
id: TCK-4090
title: "Les restes d'argent et de droits qui rendaient un résultat faux, dont le reversement d'une vente"
status: done
phase: P1
family: full
estimate: L
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#107-payoutclawback-"
  adr:
    - "docs/adr/0174-l-argent-d-une-vente-se-suit-par-parts-recues.md"
    - "docs/adr/0159-l-argent-est-tenu-par-celui-qui-l-a-recu.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-390--les-restes-qui-touchent-largent-et-les-droits"
tags: [api, front, paiements, baux, droits, migration, pistes]
---

## Objectif utilisateur

Le vendeur reçoit le prix de sa vente par le reversement, chaque somme est comptée chez celui qui la détient, et chaque droit rendu à l'écran est celui que l'API applique.

## Contexte

Réf : **P390.01**, **P390.02**, **P390.03**, **P390.04**, **P390.05**, **P390.06**, **P390.07**, **P390.08**, **P390.09**, **P390.10** du fichier de pistes. Relecture des restes d'argent et de droits, ceux du jour compris. Dix groupes rendaient un résultat faux ; les autres sont listés avec leur raison dans l'angle 390.

## Décision du porteur (déléguée)

> Amendement du 2026-12-27 à l'ADR-0174, point 6 : le reversement au vendeur, sa commission et sa reprise.
>
> Complément à l'ADR-0159 : les frais, la caution et les autres sommes d'un séjour, et la commission soldée à la main.

## Contraintes strictes (métier)

- Le calcul d'un reversement reste écrit une seule fois, dans `PayoutCalculator`.
- La commission d'une vente est celle de son contrat, jamais le taux de gestion de l'agence.
- Une vente n'est reversable qu'une fois conclue : contrat signé et bien « Vendu ».

## Delta à produire

- [x] `PayoutCalculator::whereReversable()` et `tauxDuBail()`, lus par la préparation, la création, le relevé et l'envoi des relevés.
- [x] `EarlyTerminationService::confirm()` reprend au vendeur ce qui lui avait été versé ; `EncaissementDuBailleur::suivreLaVente()` suit la conclusion.
- [x] Migration `2026_12_27_390010` : `commission_rate` à huit décimales sur `payout_lease_payment` et `payout_clawbacks`.
- [x] Séjour : toute somme saisie par le bailleur est chez lui ; ses frais sont dus à l'agence.
- [x] `LeaseAttention` : la caution n'est à rendre que par qui la détient.
- [x] Invitations : `InvitationPolicy::invitesAt()` pour les trois rôles.
- [x] `BookingService`, `PropertyCollaboratorController`, `MembresJoignables`, `GestesDuBien` : une règle corrigée chacun.
- [x] Avis d'annulation au bailleur pour une pénalité et une indemnité.

## Critères d'acceptation

- [x] AC1 — Vente conclue de 45 000 000 à 2 000 000 de commission → 43 000 000 net à la préparation, au reversement et au relevé ; pas conclue → rien.
- [x] AC2 — Vente annulée après reversement → une reprise de 43 000 000, une seule ; le mois versé ne change pas.
- [x] AC3 — Prix reçu par le vendeur → non reversable, commission due à la conclusion, restitution refusée à l'agence.
- [x] AC4 — Le bailleur rend la caution qu'il détient → succès, plus d'erreur 500.
- [x] AC5 — Frais de séjour reçus par le bailleur → retenus en entier au versement suivant.
- [x] AC6 — Administrateur sans `team.invite` → 403 sur les trois invitations ; agent créateur du bien → offre d'un client enregistrée.

## Hors périmètre

- Les factures payées en ligne à la plateforme (P355.01) : décision sur la commission.
- Les angles 358, 365 et 373, traités à part.
