---
id: TCK-3343
title: "N'est approbateur d'un reversement que celui qui peut vraiment approuver"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3209]
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#28-payout-"
  adr:
    - "docs/adr/0039-les-sorties-d-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-273--écrire-sans-pouvoir-lire--gestes-plus-larges-que-view"
tags: [api, web, payouts, autorisation, pistes]
---

## Objectif utilisateur

Une agence qui a un seuil d'approbation a bien deux personnes capables d'approuver, et personne ne voit une file « À approuver » qu'il ne peut ni lire ni vider.

## Contexte

Réf : **P273.02** du fichier de pistes. TCK-3209 a fait dépendre l'approbation de `payouts.create`. Le compte des approbateurs et l'onglet lisaient encore `payouts.approve` seule. Critères accordés : V2, V1.

## Décision du porteur

> seuls comptent comme approbateurs les membres qui peuvent vraiment approuver (`payouts.approve` et `payouts.create`) : `PayoutApprovers::holders` et les deux détenteurs qu'exige le seuil suivent cette règle, et l'onglet « À approuver » ne se montre qu'à eux ; la lecture n'est pas ouverte à `payouts.approve` seul (TCK-3209 tient) ; tests : membre à `payouts.approve` seul → non compté, onglet absent ; relâcher un seuil avec lui pour second détenteur → 403 `payout.threshold_needs_second_approver` ; spec : ADR-0039 § 4, amendée par la session

## Hypothèses (mode sans humain)

- Les deux personnes du relâchement sont deux approbateurs : un membre à `payouts.approve` seule ne demande ni ne confirme un relâchement (403 `http.forbidden`). Il peut encore resserrer le seuil. La fiche de l'agence lui montre la demande en attente, sans « Confirmer ».
- L'onglet existe aussi dans « Argent » (`/app/agency/finances`), avec la carte « À faire » du point du mois : même règle.

## Delta à produire

- [x] `PayoutApprovers::holders()` : sans argument, `payouts.approve` et `payouts.create` ; une capacité nommée reste jugée seule.
- [x] `PayoutApprovalThreshold` : le demandeur et le confirmant sont parmi les approbateurs.
- [x] `PayoutService` : le filtre de TCK-3209 sur l'avis, devenu la règle commune, est retiré.
- [x] `PaymentsTabs`, `useGestesDeLArgent` : « À approuver » exige les deux capacités.
- [x] `SectionRegles` : « Confirmer » le relâchement exige aussi `payouts.create`.
- [x] Tests : `PayoutApprovalThresholdTest`, `PaymentsTabs.test.tsx`, `AdminFinancesTabs.capacites.test.tsx`, `FicheDeLAgence.regles.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Un admin à `payouts.approve` seule n'est pas compté : seuil refusé à l'activation (422 `payout.threshold_needs_two_approvers`) et au relâchement (403 `payout.threshold_needs_second_approver`).
- [x] AC2 — Avec deux approbateurs entiers, il ne demande ni ne confirme le relâchement, et le second approbateur le confirme.
- [x] AC3 — L'onglet « À approuver » est absent avec une seule des deux capacités, présent avec les deux, dans les deux écrans.
- [x] AC4 — Sans `payouts.create`, la demande en attente se lit sans bouton de confirmation.

## Hors périmètre

- Ouvrir la lecture des reversements à `payouts.approve` seule : écarté par la décision (TCK-3209 tient).
- La demande de relâchement dont l'auteur est parti : P275.05.

## Notes d'implémentation

- Rouge avant correctif : `holders` rendait deux personnes, et la demande du membre incomplet rendait 202.
- Ablations : la garde du confirmant retirée → 1 rouge ; la seconde capacité retirée des deux écrans → 2 rouges ; « Confirmer » rendu sans condition → 1 rouge.
- `DelegationEnVigueurTest` prêtait un rôle à `payouts.approve` seule comme témoin d'approbateur : il porte désormais les deux.
- Le code vient d'un lot précédent, dont la piste était sortie avant fusion (#1932) : relu et rejoué ici, complété par la confirmation à l'écran.
