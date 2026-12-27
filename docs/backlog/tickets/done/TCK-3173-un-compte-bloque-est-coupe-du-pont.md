---
id: TCK-3173
title: "Un compte bloqué est coupé du pont dans les deux sens, jusqu'à son rétablissement"
status: done
phase: P2
family: bug
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-3171]
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  models:
    - "docs/models-spec.md#134-messagerelay-"
    - "docs/models-spec.md#1-user"
  adr:
    - "docs/adr/0132-le-pont-whatsapp-et-sms-relaie-le-fil-et-les-liens-d-action-font-un-geste.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-253--pont-whatsapp-et-sms-et-liens-daction"
tags: [api, messagerie, pont, whatsapp, securite, pistes, adr-0132]
---

## Contexte

Réf : **P253.05** du fichier de pistes, `validé` par le porteur le 2026-12-23. Critère accordé : V2.

Bloquer un compte révoque ses jetons, mais le pont n'en utilise aucun : son message WhatsApp entrait encore dans
le fil, et les messages de l'équipe lui étaient encore relayés.

## Décision du porteur

un compte bloqué est coupé du pont dans les deux sens jusqu'à son rétablissement : son message entrant n'entre ni dans un fil ni en prospect, et ne laisse qu'une trace sans le texte ; aucun relais, SMS du pont ni lien d'action ne part vers lui ; STOP et START restent lus ; rétabli, les trois reprennent sans rejouer ce qui a été écarté ; test : compte bloqué, compte rétabli et témoin actif (ADR-0132, amendement du 2026-12-23)

## Delta à produire

- [x] `PersonneDuPont::coupee()` : la règle de `PrimaryPropertyContact::joignable`, celle des notifications (TCK-1350).
- [x] Entrée : ni fil, ni prospect, ni accord à une invitation ; une trace sans le texte, rattachée au compte.
- [x] Sortie : ni relais, ni repli tardif, ni SMS retenu, ni lien d'action.
- [x] Tests : `CompteBloqueAuPontTest`.

## Critères d'acceptation

- [x] AC1 — Bloqué, il écrit : aucun message, aucun prospect, une trace sans texte.
- [x] AC2 — L'équipe écrit, un geste est attendu de lui : aucun envoi. Le témoin actif reçoit les deux.
- [x] AC3 — Bloqué, son STOP et son START sont lus.
- [x] AC4 — Rétabli : entrée, relais et lien reprennent ; rien de ce qui a été écarté n'est rejoué.

## Hors périmètre

- Le lien émis avant le blocage : P263.01.

## Notes d'implémentation

- La garde d'entrée vient APRÈS la lecture de STOP et de START.
- `AccordDuPont::lire` rend `null` quand le message n'est pas un accord, sinon les liens de sa trace : l'accord d'un
  compte bloqué est écarté sans retomber dans le rangement d'un message ordinaire.
- Ablations, une garde à la fois : entrée 1 rouge ; relais 2 ; lien 1 ; SMS retenu 1 ; accord 1.
