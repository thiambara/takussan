---
id: TCK-3449
title: "Un compte bloqué par la plateforme n'est plus compté comme approbateur d'un reversement"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3331, TCK-3343]
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#28-payout-"
  adr:
    - "docs/adr/0039-les-sorties-d-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-293--contrôles-à-deux-personnes-quand-lune-des-deux-nest-plus-là"
tags: [api, payouts, autorisation, pistes]
---

## Objectif utilisateur

Le seuil d'approbation d'une agence est toujours tenu par deux personnes qui peuvent se connecter et approuver.

## Contexte

Réf : **P293.01** du fichier de pistes, classée A1 : l'ADR-0039 § 4 et son amendement du 2026-12-23 (qui compte comme approbateur) écrivent déjà la règle. Bloquer un compte depuis la console ne touche pas à ses profils : `PayoutApprovers::holders()` le comptait encore.

## Contraintes strictes (métier)

- Le critère est `User::canOpenSession()` : `blocked` et `deleted` sortent, `inactive` reste (il ouvre une session et peut approuver).

## Delta à produire

- [x] `PayoutApprovers::holders()` écarte les comptes qui n'ouvrent plus de session. Ses autres lecteurs suivent : avis d'approbation, rappel des reversements échus, avis de facture gardée à la réouverture d'une demande.
- [x] Tests : `PayoutApprovalThresholdTest`, blocage par la route de la console.

## Critères d'acceptation

- [x] AC1 — Le demandeur d'un relâchement est bloqué : son collègue confirme → 422 `payout.threshold_request_expired`, seuil inchangé, demande effacée et tracée.
- [x] AC2 — Le second approbateur est bloqué : activer le seuil → 422 `payout.threshold_needs_two_approvers`.
- [x] AC3 — Le second approbateur est `inactive` : l'activation passe.

## Hors périmètre

- Une agence dont le seuil est déjà actif et qui n'a plus qu'un approbateur : P293.02.

## Notes d'implémentation

- Ablation : sans `canOpenSession()`, AC1 et AC2 rendent 200 (2 rouges sur 16) ; avec, 16 verts.
- Conséquence voulue : une agence dont le second approbateur est bloqué ne relâche plus son seuil (403 `payout.threshold_needs_second_approver`), là où la demande partait vers quelqu'un qui ne pouvait pas répondre.
