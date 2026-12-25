---
id: TCK-3731
title: "Le bailleur du bail restitue le dépôt sans second facteur, même administrateur d'une autre agence"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  adr:
    - "docs/adr/0033-le-telephone-verifie-est-un-identifiant-de-connexion.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-317--droits-rendus-par-lapi-face-aux-refus-posés-avant-la-policy"
tags: [back, auth, two-factor, leases, pistes]
---

## Objectif utilisateur

Un bailleur rend un dépôt de garantie de la même façon, qu'il administre ou non une autre agence.

## Contexte

Réf : **P317.02** du fichier de pistes. TCK-3318 a dispensé les parties au bail pour la résiliation anticipée ; la restitution du dépôt restait soumise au second facteur. La règle est écrite à l'ADR-0033, amendement du 2026-12-25 (« à qui et où le second facteur s'impose »), point 1.

## Décision du porteur

> le bailleur du bail, hors personnel de l'agence de ce bail, résilie et restitue le dépôt sans second facteur, comme TCK-3318 l'a fait pour ses autres gestes ; tests : la même personne, avec et sans profil d'admin ailleurs → même réponse ; personnel de l'agence du bail → second facteur exigé ; spec : ADR-0033 § 8, amendée par la session

## Delta à produire

- [x] `ProtectedActions::engageCommePartieAuBail()` couvre la restitution du dépôt, pour le seul bailleur du bail.
- [x] Test dans `MoneyOutTwoFactorTest`.

## Critères d'acceptation

- [x] AC1 — Bailleur du bail sans second facteur : la restitution rend 201, qu'il soit ou non administrateur d'une autre agence.
- [x] AC2 — Le même, administrateur de l'agence du bail : 403 `two_factor_required`.
- [x] AC3 — La résiliation : même règle, tenue par `LeaseEarlyTerminationEndpointTest` depuis TCK-3318.

## Hors périmètre

- Le locataire, qui ne restitue rien.

## Notes d'implémentation

- La résiliation immédiate (`POST /leases/{id}/terminate`) que mesurait la piste n'existe plus : TCK-3698 l'a retirée. Un bail se résilie par la voie formelle, déjà couverte ; seule la restitution restait à faire.
- Le rouge d'avant correctif vaut ablation : le correctif tient en une entrée de liste.
