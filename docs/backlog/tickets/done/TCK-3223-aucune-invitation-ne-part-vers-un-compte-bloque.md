---
id: TCK-3223
title: "Ni invitation au pont ni rappel d'invitation ne part vers un compte bloqué, et tout envoi hors notification est classé"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-3169, TCK-3173]
blocks: []
spec_refs:
  features:
    - "docs/features.md#23-notifications"
    - "docs/features.md#17-communication--messagerie"
  models:
    - "docs/models-spec.md#48-invitation-"
    - "docs/models-spec.md#1-user"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-263--compte-bloqué-ou-supprimé-hors-session"
tags: [api, web, invitations, pont, comptes, pistes]
---

## Contexte

Réf : **P263.03** du fichier de pistes, `validé` par le porteur le 2026-12-23. Critère accordé : V7. C'est le reste de
[TCK-3169](TCK-3169-un-compte-bloque-ne-recoit-ni-resume-ni-sms-reporte.md).

L'écouteur `RienPourUnCompteNonJoignable` ne voit que les notifications Laravel. L'invitation au pont et le rappel
d'invitation partent hors de lui, et atteignaient encore un compte bloqué.

## Décision du porteur

le reste de TCK-3169 : aucune invitation au pont ni aucun rappel d'invitation ne part vers un compte bloqué ; l'agence lit « Cette personne ne peut pas être jointe pour le moment. », sans que le blocage soit nommé ; les SMS du pont suivent P253.05 ; un recensement exige que tout envoi hors notification (`envoyerGabarit`, `RelaisSortant::envoyer`, `Mail::to`) soit classé

## Delta à produire

- [x] `InvitationsDuPont::joindre` : 422 `pont.unreachable` (code et texte existants) pour un compte bloqué ou supprimé ;
  l'écran du fil le dit.
- [x] `InvitationService` : le rappel automatique saute l'invitation dont le compte n'est pas joignable ; la relance à la
  main et l'envoi rendent 422 `invitation.recipient_unreachable`, avec le texte du porteur.
- [x] `DeferredSmsGuard` : un SMS d'invitation retenu pour la nuit relit le compte au matin.
- [x] Recensement : `EnvoisHorsNotificationRecensesTest`.

## Critères d'acceptation

- [x] AC1 — Bailleur bloqué ou supprimé, « Joindre par WhatsApp » → 422 `pont.unreachable`, aucun envoi, aucun relais ;
  rétabli → l'invitation part.
- [x] AC2 — Compte bloqué, `invitations:remind` → ni courriel ni SMS, et rien n'est noté ; rétabli avant l'échéance, le
  rappel part au passage suivant.
- [x] AC3 — Relance à la main → 422, l'agence lit « Cette personne ne peut pas être jointe pour le moment. », le jeton
  déjà reçu ne change pas.
- [x] AC4 — Un appel de plus à `Mail::…`, `envoyerGabarit()` ou `RelaisSortant::envoyer()` rougit tant qu'il n'est pas
  classé.

## Hors périmètre

- L'invitation partagée par l'invitant lui-même (ADR-0123) : la plateforme n'envoie rien, elle ne change pas.
- Les SMS remis directement au routeur (codes, effacement) : ce sont des avis du compte, hors des trois formes nommées
  par la décision.

## Notes d'implémentation

- Les SMS du pont suivaient déjà P253.05 (TCK-3173) : rien à faire de plus ici.
- La décision nomme le rappel ; le premier envoi est refusé de même, parce que `docs/features.md` § 2.3 dit « par aucun
  chemin d'envoi » et que le recensement aurait classé un envoi non gardé.
- Le recensement compte les appels par fichier, commentaires retirés, et reconnaît `RelaisSortant` par la variable typée :
  `envoyer()` est un nom courant. Il lit une forme, pas une garde.
- Rouge avant correctif : 5 cas, les témoins actifs passaient. Ablations, une par une, chacune rouge sur son cas :
  `joindre`, le rappel (2 cas), la relance, l'envoi, la garde de nuit, un `Mail::raw` non classé.
