---
id: TCK-3183
title: "L'effacement d'un compte vide aussitôt son numéro dans le pont, et révoque ses liens d'action"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-3179]
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  models:
    - "docs/models-spec.md#134-messagerelay-"
    - "docs/models-spec.md#136-actionlink-"
  adr:
    - "docs/adr/0132-le-pont-whatsapp-et-sms-relaie-le-fil-et-les-liens-d-action-font-un-geste.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-263--compte-bloqué-ou-supprimé-hors-session"
tags: [api, pont, compte, rgpd, pistes, adr-0132]
---

## Contexte

Réf : **P263.06** du fichier de pistes, `validé` par le porteur le 2026-12-23. Critère accordé : V3.

`AccountDeletionService::anonymize()` ne lisait ni `message_relays` ni `action_links` : le numéro d'un compte
effacé y restait jusqu'à 97 jours, avec son `user_id`, et ses liens restaient vivants.

## Décision du porteur

l'effacement d'un compte vide aussitôt son numéro dans `message_relays` et `action_links`, sans toucher `updated_at` des relais, et révoque ses liens d'action ; test : aucune ligne des deux tables ne porte le numéro, le relais d'un autre compte garde le sien (ADR-0132, amendement du 2026-12-23)

## Delta à produire

- [x] `anonymize()` vide `phone` dans les deux tables et pose `revoked_at` sur les liens encore vivants.
- [x] `SuiviDesSms::peutPartir` refuse un relais programmé sans numéro.
- [x] Tests : `AccountDeletionExecuteTest`.

## Critères d'acceptation

- [x] AC1 — Après l'effacement, aucune ligne des deux tables ne porte le numéro du compte.
- [x] AC2 — `updated_at` des relais ne bouge pas ; le relais et le lien d'un autre compte gardent leur numéro.
- [x] AC3 — Les liens vivants sont révoqués ; un lien déjà utilisé le reste, sans être dit révoqué.
- [x] AC4 — Un SMS du pont retenu pour la nuit ne part pas vers le compte effacé.

## Hors périmètre

- Un relais au nom d'un autre compte qui porterait le même numéro : il garde le sien.

## Notes d'implémentation

- Un relais SANS compte (fiche invitée, prospect) se retrouve par le numéro, et seulement par un numéro VÉRIFIÉ du
  compte : un numéro non vérifié peut être celui d'un tiers (règle de TCK-1025).
- Vider le numéro rendait muette la relecture de l'opposition avant un SMS retenu (`oppose('')`) : d'où la garde de
  `peutPartir`.
- Ablations : `toBase()` retiré 1 rouge ; numéros non vérifiés compris 1 ; révocation 1 ; garde du SMS retenu 1.
