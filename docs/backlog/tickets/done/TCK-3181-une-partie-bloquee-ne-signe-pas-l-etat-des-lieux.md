---
id: TCK-3181
title: "Une partie dont le compte est bloqué ne signe pas l'état des lieux, ni par son lien ni sur place"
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
    - "docs/models-spec.md#24-inventory-"
    - "docs/models-spec.md#136-actionlink-"
  adr:
    - "docs/adr/0132-le-pont-whatsapp-et-sms-relaie-le-fil-et-les-liens-d-action-font-un-geste.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-263--compte-bloqué-ou-supprimé-hors-session"
tags: [api, inventory, signature, liens-d-action, securite, pistes, adr-0098, adr-0132]
---

## Contexte

Réf : **P263.02** du fichier de pistes, `validé` par le porteur le 2026-12-23. Critère accordé : V2.

Ni `canSignAs`, ni la voie sur place, ne lisaient `users.status`. Un compte bloqué recevait encore un code par son
lien et signait. Sur place, l'API répondait 202 sans qu'aucun SMS ne parte, et l'agent n'en savait rien.

## Décision du porteur

la garde de P263.01, posée avant l'envoi du code : aucun SMS, aucune signature ; pour la voie sur place aussi, l'agent lit « Cette personne ne peut pas signer pour le moment. », sans que le blocage soit nommé, et l'état des lieux attend sa signature jusqu'au rétablissement ; test : locataire et bailleur bloqués, par le lien et sur place

## Delta à produire

- [x] Par le lien : la garde de P263.01 (TCK-3179) passe avant l'envoi du code et avant la signature.
- [x] Sur place : `InventorySignatureService` refuse le code et la signature, 422
  `inventory_signature.signatory_unavailable`.
- [x] Tests : `InventoryPartieBloqueeTest`.

## Critères d'acceptation

- [x] AC1 — Locataire et bailleur bloqués, par le lien : 410, aucun SMS, aucune signature.
- [x] AC2 — Les mêmes, sur place : l'agent lit « Cette personne ne peut pas signer pour le moment. », sans que le
  blocage soit nommé ; aucun SMS, aucune signature.
- [x] AC3 — Bloquée après l'envoi du code : le code ne sert pas et n'est pas consommé ; rétablie, elle signe avec.

## Hors périmètre

- La signature du personnel « pour le compte du » bailleur (`leases.sign`, sans code) : c'est la signature de
  l'agence, pas celle de la partie.
- La signature du bail lui-même.

## Notes d'implémentation

- Aucun changement au front : `SignaturesSurPlace` affiche déjà le message de l'API pour ce groupe de codes.
- Le texte `wo` est le français tel quel.
- Ablations : garde du code sur place 2 rouges ; garde de la signature sur place 2 ; garde du lien 2.
