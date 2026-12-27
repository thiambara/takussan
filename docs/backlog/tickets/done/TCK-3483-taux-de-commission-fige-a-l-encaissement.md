---
id: TCK-3483
title: "Le taux de commission de l'agence se fige sur la pièce à l'encaissement"
status: done
phase: P2
family: bug
estimate: M
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#28-payout-"
    - "docs/models-spec.md#107-payoutclawback-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-283--réglage-dargent-dune-agence-changé-alors-que-des-pièces-sont-ouvertes"
tags: [back, front, paiements, reversements, pistes]
---

## Objectif utilisateur

Changer le taux de commission de l'agence ne réduit plus le net déjà annoncé à un bailleur.

## Contexte

Réf : **P283.02** du fichier de pistes, `validé`. Critère accordé : V1, et la colonne qu'il demande (V4, additive). ADR-0039 est déjà amendé par la session (2026-12-24, point 1). Le calcul prenait le taux du jour pour toute pièce non reversée dont le bail ne porte pas de taux.

## Décision du porteur

> le taux de commission de l'agence se fige sur la pièce à l'encaissement, dans une colonne nullable, comme `platform_fee_pct_at_payment` ; le calcul lit ce taux, puis celui d'aujourd'hui pour les pièces encaissées avant la livraison, sans reprise de données ; un taux propre au bail garde sa priorité ; le réglage dit « S'applique aux loyers encaissés à partir de maintenant ; ceux déjà encaissés gardent leur taux. » (`en` équivalent, texte français en `wo`) ; tests : encaissé à 8 %, taux porté à 12 % → 8 %, encaissé après → 12 %, relevé et reversement au même net ; `docs/models-spec.md` aligné en session ; spec : ADR-0039, écrite ou amendée par la session

## Contrat de données

- `lease_payments.agency_commission_rate_at_payment`, `lease_payments.late_fee_commission_rate_at_payment`, `booking_payments.agency_commission_rate_at_payment` : `decimal(5,2)` nullables, masquées à la sérialisation, jamais écrites par le client.
- Priorité du calcul : copie du reversement → taux du bail → taux figé → taux du jour de l'agence.

## Delta à produire

- [x] Migration `2026_12_24_348300`, sans reprise de données.
- [x] `PaymentPlatformFeeObserver` fige le taux à la transition vers `paid`, et celui de la pénalité quand `late_fee_paid_at` se pose.
- [x] `PayoutCalculator::computeIn()`.
- [x] `SectionFacturation` : la phrase du porteur sous le taux de commission ; le texte du groupe ne parle plus des « nouveaux biens ».
- [x] Tests : `TauxDeCommissionALEncaissementTest` (neuf), `OwnerStatementTest`, `FicheDeLAgence.facturation.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Encaissé à 8 %, taux porté à 12 % : 8 % ; encaissé après : 12 % ; préparation, relevé et reversement au même net.
- [x] AC2 — Même règle pour un acompte de séjour, et pour une pénalité au jour de son propre règlement.
- [x] AC3 — Le taux du bail garde sa priorité ; une pièce d'avant la livraison suit le taux du jour.
- [x] AC4 — Le réglage dit ce que le changement touche.

## Hors périmètre

- `docs/models-spec.md` : fermée à l'agent, les trois colonnes s'y décrivent en session.
- Aucun avis au bailleur ou à l'équipe au changement de taux : la décision ne le demande pas.

## Notes d'implémentation

- Hypothèse : la pénalité se règle à sa propre date, d'où une colonne à elle, là où la décision parle d'« une colonne ».
- Hypothèse : une agence sans taux fige 0 %, comme l'écran le dit (« Laissé vide, ce taux vaut 0 % »). Un premier taux réglé plus tard ne touche donc pas les loyers déjà encaissés.
- Le taux figé est celui du jour où l'encaissement s'enregistre, même si `paid_at` est antidaté.
- `toArray()` d'un paiement part dans l'export du droit d'accès, qui masque déjà la commission du bail au locataire : d'où `$hidden`.
- `OwnerStatementTest::test_p177_02_…` affirmait l'ancienne règle (pièce encaissée puis taux changé → 12 %) : les deux lignes sont inversées, l'attendu chiffré ne bouge pas.
- L'apostrophe de la phrase est typographique (’), comme le reste de `fr.json` ; `wo` porte le texte français.
- Ablations, chacune remise : taux figé ignoré pour les loyers → 4 rouges, pour la pénalité → 1, pour l'acompte → 1 ; figer à chaque sauvegarde au lieu de la transition → 2 ; `$hidden` vidé → 1 ; phrase retirée de l'écran → 1.
