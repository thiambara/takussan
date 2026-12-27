---
id: TCK-3318
title: "La résiliation anticipée demande le même second facteur que la résiliation"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-276--gardes-tenues-par-une-liste-de-chemins-écrite-à-la-main"
tags: [back, 2fa, baux, pistes]
---

## Objectif utilisateur

Qu'un compte d'agence volé, sans second facteur, n'engage plus une indemnité ni ne résilie un bail par le second chemin.

## Contexte

Réf : **P276.04** du fichier de pistes. `terminate` est gardé depuis TCK-609 parce qu'il engage une indemnité ; or c'est `early-termination` qui la calcule et la facture, et `early-termination/confirm` qui résilie. Règle : [ADR-0033](../../../adr/0033-le-telephone-verifie-est-un-identifiant-de-connexion.md) § 8, amendée le 2026-12-23.

## Décision du porteur

« le personnel de l'agence engage (`early-termination`) et confirme (`early-termination/confirm`) une résiliation anticipée sous le même second facteur que `terminate` (403 `two_factor_required` sans 2FA), et le contrôleur entre dans la famille de la garde ; l'annulation, le locataire et le bailleur : inchangés ; tests : admin sans 2FA → 403 sur les deux gestes, avec → 201 et 200, locataire et bailleur sans 2FA → 201 ; spec : ADR-0033 § 8, amendée par la session »

## Delta à produire

- [x] `LeaseEarlyTerminationController` entre dans `FAMILY_CONTROLLERS`, ses gestes `store` et `confirm` dans `AGENCY_TWO_FACTOR` ; `destroy` est exempté avec son motif.
- [x] `ProtectedActions::engageCommePartieAuBail()` : le locataire qui donne congé et le bailleur hors du personnel de l'agence du bail ne sont pas concernés.

## Critères d'acceptation

- [x] AC1 — Admin sans second facteur : 403 `two_factor_required` pour engager et pour confirmer, rien d'écrit ; avec : 201 et 200.
- [x] AC2 — L'annulation reste ouverte sans second facteur.
- [x] AC3 — Locataire et bailleur sans second facteur : 201, y compris s'ils administrent une autre agence.
- [x] AC4 — Un agent y est tenu quand son agence l'exige de l'équipe.

## Hors périmètre

- `terminate` lui-même, qui juge encore admin « où que ce soit » : inchangé.

## Notes d'implémentation

- `TwoFactorRequirement::requiredAtAgency` exige le second facteur de tout admin d'agence, même pour un geste fait ailleurs : sans l'exemption des parties, un admin locataire de son logement n'aurait plus pu donner congé.
- Hypothèse : le bailleur qui est aussi du personnel de l'agence du bail (admin compris) y est tenu, comme pour `terminate`.
- Front : rien à changer, `useApiMutation` ouvre déjà la boîte du second facteur sur ce code.
- Ablation : quatre mutants (confirmer non gardé, aucune exemption, locataire exempté aussi pour confirmer, bailleur admin exempté) → rouges.
