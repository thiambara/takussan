---
id: TCK-4025
title: "Saisir, puis annuler, le règlement d’une pénalité de retard"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-349--encaissement-saisi-par-erreur-à-la-main"
tags: [api, front, paiements, baux, pistes]
---

## Objectif utilisateur

« Marquer la pénalité réglée » demande le moyen et la date avant d'enregistrer, et ce règlement s'annule seul.

## Contexte

Réf : **P349.04** du fichier de pistes. Un clic au menu suffisait, sans date ni moyen, et rien ne le défaisait. Règle : ADR-0158, points 3 à 5 et 8.

## Décision du porteur

> ADR-0158, points 3 à 5 et 8 : « Marquer la pénalité réglée » ouvre une feuille comme celle du loyer, avec le montant, le moyen et la date, et rien ne part avant la validation ; le règlement d'une pénalité saisi à la main s'annule comme celui d'un loyer, seul, sans toucher au loyer, avec les mêmes droits, motif et refus ; la feuille est livrable avant l'annulation ; tests : ouverture → aucun appel ; date et moyen envoyés et gardés ; date de demain → refusée ; pénalité annulée → de nouveau due, loyer inchangé ; pénalité déjà reversée → reprise de sa seule part ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- Le loyer ne bouge jamais : ni statut, ni date, ni moyen.
- Seul un règlement constaté par l'agence s'annule ; mêmes droits, motif et refus que pour le loyer (P349.01).
- Déjà versée au bailleur, seule la part de la pénalité est reprise.

## Delta à produire

- [x] Feuille `SaisirUnReglement` (montant, moyen, date au plus tard le jour même), réutilisable ; `MarquerLaPenaliteReglee` garde le passage outre d'un paiement en ligne en cours, avec la saisie.
- [x] `POST /api/lease-payments/{payment}/late-fee/annul` (`reason`), `AnnulationDeLaPenalite`, `abilities.annul_late_fee`, événement de journal `late_fee_annulled`.
- [x] `EncaissementDejaVerse::reprendreLaPenalite` ; `PayoutCalculator::whereLateFeeSettled` admet la ligne annulée qui garde une pénalité déjà versée.

## Critères d'acceptation

- [x] AC1 — Ouvrir la feuille → aucun appel ; la date et le moyen partent et sont gardés ; demain est refusé.
- [x] AC2 — Pénalité annulée → de nouveau due, loyer inchangé, brut du mois recalculé.
- [x] AC3 — Pénalité déjà versée → reprise de sa seule part nette, relevé du mois versé inchangé, vrai règlement reversé.
- [x] AC4 — Réglée en ligne, rapprochée, dans un reversement non versé → 422 ; agent, bailleur, locataire → 403 ; sans motif → 422.

## Hors périmètre

- Afficher le moyen de la pénalité dans l'échéancier : la ressource ne le rend pas.

## Notes d'implémentation

- Aucun avis rectificatif : constater une pénalité réglée n'en envoyait aucun.
- Réglée le jour du loyer, la pénalité est dans le même virement (TCK-833) : le rapprochement du loyer bloque aussi son annulation.
- Un refus se lit dans la feuille, plus dans un toast (ADR-0133 § 14) ; trois cas de `LeaseSchedule.test.tsx` suivent.
- Ablation : lecture de la ligne d'archive retirée, et contrôle du virement commun retiré → 2 rouges sur 18.
