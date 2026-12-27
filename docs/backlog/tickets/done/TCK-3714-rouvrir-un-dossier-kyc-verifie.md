---
id: TCK-3714
title: "Rouvrir un dossier KYC vérifié à tort et retirer la vérification"
status: done
phase: P2
family: applicatif
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#2-agency"
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
    - "docs/adr/0125-l-espace-pro-de-l-orientation-est-une-agence-verifiee-ensuite.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-314--décisions-du-personnel-que-rien-ne-permet-de-reprendre"
tags: [api, front, kyc, console, notifications, pistes]
---

## Objectif utilisateur

La plateforme retire une vérification donnée à tort, et l'agence corrige son dossier.

## Contexte

Réf : **P314.04** du fichier de pistes. Un dossier vérifié était verrouillé des deux côtés jusqu'à l'échéance de la pièce du dirigeant ; suspendre l'agence laissait `is_verified` à vrai. TCK-3080 § 1 avait écarté tout geste de retrait : le porteur revient dessus.

**Décision du porteur** : validé — « Rouvrir le dossier » dans la console, au seul `super_admin`, avec motif et journal : le dossier KYC revient « à compléter », `is_verified` passe à `false` et `verified_at` est vidé ; le statut de l'agence et ses biens en ligne ne changent pas, ses reversements restent bloqués jusqu'à la nouvelle vérification ; l'agence est prévenue avec le motif ; seule la décision KYC vérifie de nouveau ; ceci revient sur TCK-3080 § 1 ; tests : agence vérifiée → dossier rouvert, puis suspendue et réactivée → toujours non vérifiée ; autre opérateur → 403 ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0048 § 6, amendée par la session

## Contrat de données

- `POST /api/admin/kyc/{dossier}/reopen` {reason, 5 à 2000 caractères} → dossier `pending`, `rejection_reason` = le motif, `reviewed_*` et `expires_at` vides ; 422 `kyc.not_reopenable` hors `verified`.
- Agence : `is_verified` faux, `verified_at` vide ; rien d'autre.
- Avis `kyc.reopened` {reason} aux destinataires du verdict KYC ; journal `kyc_reopened`, avec l'auteur, la date et l'échéance d'avant.

## Contraintes strictes (métier)

- `super_admin` seul, par le refus par défaut de la console, comme `verify` et `reject`.
- La vérification garde sa seule porte : la décision KYC.

## Delta à produire

- [x] Le geste, son avis, sa ligne de journal et d'historique d'agence.
- [x] « Rouvrir le dossier… » dans le panneau KYC de la console, avec sa conséquence et un motif exigé.
- [x] L'écran « Vérification de l'agence » montre le motif d'un dossier rouvert.

## Critères d'acceptation

- [x] AC1 — Vérifiée puis rouverte, puis suspendue et réactivée → toujours non vérifiée.
- [x] AC2 — Statut de l'agence et de ses biens inchangés.
- [x] AC3 — `support`, `viewer`, admin d'agence → 403.
- [x] AC4 — Pièce remplacée, soumise, vérifiée → l'agence est vérifiée de nouveau.

## Hors périmètre

- Un renouvellement en cours d'examen (`submitted`, agence encore vérifiée) : il se décide d'abord.
- L'amendement de l'ADR-0048 § 6, réservé à la session.

## Notes d'implémentation

- `reviewed_at` est vidé : la console lit « Rejeté le … » sur tout dossier non soumis qui en porte un.
- `verified_at` vide a deux effets existants (ADR-0125 § 5) pour une agence ouverte en libre-service : aucun bien neuf en ligne, et plus de fiche publique d'agence.
- Le blocage des reversements est celui de l'approbation (`platform_payout.agency_unverified`) : un reversement déjà approuvé suit son cours.
- Ablations API : agence non touchée, `verified_at` gardé, garde du statut, avis — chacune rouge. Front : motif facultatif, motif non montré à l'agence → rouges.
