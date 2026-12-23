---
id: TCK-3179
title: "Le lien d'action d'un compte bloqué ou supprimé rend 410, et resert une fois le compte rétabli"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-3173]
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  models:
    - "docs/models-spec.md#136-actionlink-"
    - "docs/models-spec.md#1-user"
  adr:
    - "docs/adr/0132-le-pont-whatsapp-et-sms-relaie-le-fil-et-les-liens-d-action-font-un-geste.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-263--compte-bloqué-ou-supprimé-hors-session"
tags: [api, pont, liens-d-action, securite, pistes, adr-0132]
---

## Contexte

Réf : **P263.01** du fichier de pistes, `validé` par le porteur le 2026-12-23. Critère accordé : V2.

Bloquer un compte coupe ses jetons, pas ses liens d'action, qui valent 7 jours. Un prestataire bloqué acceptait
encore une intervention, et recevait la rue, le téléphone du demandeur et le code du portail.

## Décision du porteur

tout lien d'action d'un compte qui ne peut pas ouvrir de session (`User::canOpenSession()`) rend le 410 d'un lien révoqué, à la lecture, au geste et à la demande de code, sans rien écrire ni montrer ; le lien n'est pas révoqué : il resert si le compte est rétabli avant son échéance ; test : compte bloqué × chaque geste du registre, puis rétabli (ADR-0132, amendement du 2026-12-23)

## Delta à produire

- [x] `LiensDAction::lienVivant` lit `User::canOpenSession()` : 410 `action_link.revoked`.
- [x] Tests : `LienDUnCompteBloqueTest`.

## Critères d'acceptation

- [x] AC1 — Compte bloqué ou supprimé, chaque geste du registre : lecture et geste rendent 410, rien n'est écrit, ni
  sur l'objet ni sur le lien (`opened_at` compris).
- [x] AC2 — La demande de code rend 410, aucun SMS.
- [x] AC3 — Le lien n'est pas révoqué : rétabli, le compte lit et agit.

## Hors périmètre

- La signature sur place d'une partie bloquée : P263.02.

## Notes d'implémentation

- Un seul point de garde : `lienVivant` sert la lecture, le geste (avant validation du corps, puis sous verrou) et la
  demande de code.
- Le test parcourt `GestesParLien::gestes()` : un geste ajouté au registre sans scène le fait échouer.
- Ablation : garde retirée → 4 rouges sur 4.
