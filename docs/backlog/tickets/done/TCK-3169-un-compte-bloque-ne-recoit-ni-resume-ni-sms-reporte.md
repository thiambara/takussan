---
id: TCK-3169
title: "Un compte bloqué ne reçoit plus ni le résumé du lundi, ni le résumé de ses notifications, ni un SMS reporté à la nuit"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-2363]
blocks: []
spec_refs:
  features:
    - "docs/features.md#23-notifications"
  models:
    - "docs/models-spec.md#1-user"
  adr:
    - "docs/adr/0032-l-api-n-ecrit-plus-de-prose.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-263--compte-bloqué-ou-supprimé-hors-session"
tags: [api, notifications, comptes, sms, pistes]
---

## Contexte

Réf : **P263.03** du fichier de pistes, `validé (délégué)` le 2026-12-23. Critère accordé : V7.

TCK-2363 coupe les avis d'un compte non joignable dans un écouteur de `NotificationSending`. Trois
envois ne passent pas par lui : le gabarit WhatsApp du résumé du lundi, le résumé quotidien ou
hebdomadaire des notifications (`Mail::to`), et le SMS que les heures calmes ont reporté au matin,
dont le compte a pu être bloqué dans la nuit.

## Décision du porteur (déléguée)

un compte non joignable (`PrimaryPropertyContact::joignable`) ne reçoit plus ni le résumé du lundi, ni le résumé quotidien ou hebdomadaire des notifications, ni un SMS reporté par les heures calmes ; le résumé du lundi l'écarte avant de réserver la semaine, sans trace d'envoi ; `BuildUserDigestJob` relit le compte au départ et ne marque rien comme résumé ; le SMS reporté d'une notification adressée à un compte relit ce compte au départ, sauf un avis de son compte (la liste fermée d'ADR-0032), et celui d'un contact sans compte part comme aujourd'hui ; un test par chemin, compte bloqué et témoin actif ; reste : l'invitation au pont et le rappel d'invitation vers un compte bloqué, avec ce que l'agence en lit, les SMS du pont (P253.05), et le recensement des envois hors notification

## Delta à produire

- [x] `ResumeDuLundi::envoyer()` : un compte non joignable est écarté avant `insertOrIgnore`.
- [x] `BuildUserDigestJob` : rien ne part ni n'est marqué résumé pour un compte non joignable.
- [x] Le contexte d'un SMS adressé à un `User` porte l'identifiant du compte, par `SmsChannel` et
  par le repli SMS de `WhatsappChannel`, sauf pour un avis de son compte ; `SendDeferredSmsJob` relit
  ce compte au départ.
- [x] La liste fermée d'ADR-0032 reste écrite à un seul endroit, l'écouteur
  `RienPourUnCompteNonJoignable`.
- [x] Tests : `ResumeDuLundiTest`, `RienPourUnCompteNonJoignableTest`.

## Critères d'acceptation

- [x] AC1 — Bailleur bloqué, case WhatsApp ou e-mail allumée, `owners:weekly-digest` → aucun gabarit,
  aucun courriel, aucune ligne `owner_weekly_digests` ; actif → le résumé part.
- [x] AC2 — Compte bloqué entre la mise en file et le worker, `BuildUserDigestJob` → aucun courriel,
  `digested_at` reste nul ; actif → le courriel part et la ligne est marquée.
- [x] AC3 — SMS d'une notification reporté à 23 h 30, compte bloqué ou effacé dans la nuit → rien ne
  part au matin, par le canal SMS comme par le repli de WhatsApp ; actif → le SMS part.
- [x] AC4 — L'avis d'un compte à lui-même et le SMS d'un contact sans compte ne portent pas de compte
  à relire : ils partent comme avant.

## Hors périmètre

- Le repli SMS d'un accusé WhatsApp `failed` tardif (`SendSmsAfterLateWhatsappFailureJob`) : il n'est
  pas reporté par les heures calmes, et la décision ne le nomme pas.

## Reste à faire

l'invitation au pont et le rappel d'invitation vers un compte bloqué, avec ce que l'agence en lit, les SMS du pont (P253.05), et le recensement des envois hors notification

## Notes d'implémentation

- Le résumé du lundi par e-mail ne partait déjà pas vers un compte bloqué (l'écouteur le coupait), mais
  `ResumeDuLundi` notait « envoyé » : le test compte aussi la trace, et rejoue la commande une fois le
  compte débloqué.
- Deux canaux remettent un SMS au routeur : `SmsChannel` et le repli de `WhatsappChannel`. Le second a
  son propre contexte ; sans lui, tout SMS parti d'une préférence WhatsApp échappait à la relecture.
- `deferred_account` est une clé à part de `deferred_guard` : un même SMS peut avoir un lien et un compte
  à relire. Un job déjà en file au déploiement ne porte pas la clé et part comme avant.
- Rouge avant correctif : les 2 cas du résumé du lundi, les 3 cas du SMS reporté vers un compte bloqué
  ou effacé, et le résumé des notifications ; les témoins actifs du SMS passaient.
- Ablations, une par une, chacune rouge sur son cas : la condition de `ResumeDuLundi` (WhatsApp et
  e-mail), celle de `BuildUserDigestJob`, la relecture de `SendDeferredSmsJob` (3 cas), le contexte de
  `SmsChannel`, celui de `WhatsappChannel`, l'exception des avis du compte.
