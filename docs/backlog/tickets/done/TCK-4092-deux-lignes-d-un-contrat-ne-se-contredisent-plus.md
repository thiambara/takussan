---
id: TCK-4092
title: "Deux lignes d'un contrat ne se contredisent plus"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-392--deux-champs-dune-pièce-signée-se-contredisent"
tags: [api, front, baux, signature, pistes]
---

## Objectif utilisateur

Une pièce signée ne dit pas une chose et son contraire.

## Contexte

Réf : **P392.01**, **P392.02**, **P392.03**, **P392.04** du fichier de pistes. Des champs saisis séparément (type et dates, loyer et prix, parties du contrat) s'imprimaient côte à côte sans être rapprochés.

## Décision du porteur (déléguée)

> Un garant n'est jugé être le locataire que si le nom et un moyen de contact coïncident.
>
> Une date de réalisation à venir est corrigée à l'envoi plutôt que refusée : les parties sont sur place.

## Contraintes strictes (métier)

- Le contrôle avant signature ne porte que sur un brouillon : un contrat déjà figé n'est jamais rejugé.
- Un refus doit être certain : pas de rapprochement sur le seul nom ou le seul téléphone.

## Delta à produire

- [x] `CoherenceDuContrat`, appelé à la saisie, à la demande de signature et à la signature papier.
- [x] 422 `lease.tenant_is_landlord`, `lease.guarantor_is_tenant`, `lease_signature.seasonal_without_end` ; `end_date` exigée pour une location saisonnière.
- [x] Prix de vente écarté d'une location, à l'écriture et au PDF ; loyer du renouvellement supérieur à zéro.
- [x] État des lieux : date de réalisation à venir ramenée à l'envoi.
- [x] Formulaire de création et dialogue de renouvellement : fin obligatoire pour une location saisonnière.

## Critères d'acceptation

- [x] AC1 — Location saisonnière sans fin → refusée à la création, au renouvellement et avant signature.
- [x] AC2 — Location avec prix de vente envoyé → enregistrée et imprimée sans lui.
- [x] AC3 — Locataire = bailleur, ou garant = locataire → 422 ; garant de la même famille au même numéro → accepté.

## Hors périmètre

- Contrats déjà signés ou en attente de signature : non rejugés.
