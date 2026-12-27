---
id: TCK-3992
title: "« Payer » part chez le fournisseur dès la réponse, et fermer la feuille avant elle annule le départ"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-2650]
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-336--le-succès-d'un-geste-dit-seulement-après-la-relecture-des-listes"
tags: [front, payments, pistes]
---

## Objectif utilisateur

Qui paie arrive chez Wave ou Orange Money sans attendre une page qu'il quitte. Qui ferme la feuille n'y est pas envoyé.

## Contexte

Réf : **P336.03** du fichier de pistes. Ouvrir un paiement relisait le résumé du loyer et l'historique, et attendait ces lectures avant de partir. La feuille fermée pendant l'attente, la page partait quand même.

## Décision du porteur

« Payer » part vers la page du fournisseur dès la réponse de l'API, sans attendre la relecture ; la relecture ne se fait que sur erreur (`relireSurErreur`, 409 de TCK-2650) ; si la feuille a été fermée avant la réponse, la page ne part pas, et le paiement ouvert suit la reprise ou l'expiration d'aujourd'hui ; le sélecteur générique suit la même règle ; aucun montant ne change ; tests : résumé du loyer retenu → départ immédiat ; feuille fermée pendant l'attente → aucun départ ; 409 → relecture et message

## Delta à produire

- [x] `useInitiatePayment` ne relit que sur erreur, sans attendre.
- [x] `useLancerLePaiement` ne part que si l'écran qui a lancé le paiement est resté ouvert.
- [x] La feuille du locataire et le sélecteur générique lui disent s'ils sont ouverts.

## Critères d'acceptation

- [x] AC1 — résumé du loyer retenu → départ immédiat, aucune relecture.
- [x] AC2 — écran fermé avant la réponse → aucun départ, même s'il a été rouvert entre-temps.
- [x] AC3 — 409 → message affiché, résumé et historique relus.

## Hors périmètre

- Les montants, la reprise et l'expiration d'un paiement ouvert ne changent pas.

## Notes d'implémentation

- `relireSurErreur` exige une liste `invalidate`, relue aussi au succès : la relecture passe donc par `onError`.
- Ablations : relecture attendue remise → 2 rouges ; garde d'ouverture retirée → 4 rouges.
