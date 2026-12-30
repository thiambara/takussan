---
id: TCK-3105
title: "Une invitation WhatsApp qui n'est pas partie ne se dit plus envoyée"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  models:
    - "docs/models-spec.md#134-messagerelay-"
  adr:
    - "docs/adr/0132-le-pont-whatsapp-et-sms-relaie-le-fil-et-les-liens-d-action-font-un-geste.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-253--pont-whatsapp-et-sms-et-liens-daction"
tags: [api, front, messagerie, pont, whatsapp, pistes, adr-0132]
---

## Objectif utilisateur

L'agent qui touche « Joindre par WhatsApp » sait si l'invitation est partie, et quoi faire sinon.

## Contexte

Réf : **P253.07** du fichier de pistes, `validé`. `POST …/pont/invitations` rendait 201 quel que soit le
sort de l'envoi, et l'écran disait « Invitation envoyée » sur ce seul succès.

## Décision du porteur

> l'écran ne dit « Invitation envoyée, en attente d'accord » que si le contexte rend `invitation_en_attente` ; l'API distingue par un code trois cas où rien n'est confirmé : refus du canal → texte existant « L'invitation n'a pas pu partir. Réessayez. », bouton gardé ; échec ambigu → « Nous ne savons pas si l'invitation est partie. Attendez quelques minutes avant de la renvoyer. », bouton gardé ; aucun gabarit approuvé → « Les invitations WhatsApp ne sont pas encore disponibles. », sans bouton

## Contraintes strictes (métier)

- L'invitation non partie garde sa trace (`message_relays`, `echec` ou `non_envoye`).
- Aucun numéro ni motif du fournisseur dans la réponse.

## Delta à produire

- [x] `InvitationsDuPont` : 422 à code `pont.invitation_refused`, `pont.invitation_uncertain` ou
  `pont.invitation_unavailable` ; libellés dans `lang/{fr,en,wo}/errors.php`.
- [x] Écran, participant et fiche sans compte : l'état vient du contexte relu ; un texte par code.
- [x] Tests : `RelaisSortantTest` et `InvitationAuPont.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Refus, échec ambigu et gabarit absent rendent chacun leur code ; le contexte ne dit pas « en attente ».
- [x] AC2 — L'appel réussi sans `invitation_en_attente` au contexte n'affiche pas « envoyée ».
- [x] AC3 — Chaque code a son texte ; le bouton disparaît pour le seul gabarit absent.

## Hors périmètre

- Une fois le panneau remonté, l'échec précédent ne se relit pas : le contexte ne le porte pas.
- `invitation_unavailable` couvre tout cas où aucun canal n'a rien tenté, l'intégration WhatsApp absente comprise.

## Notes d'implémentation

- Le bouton reste désactivé jusqu'à la relecture du contexte : `useApiMutation` l'attend avant de se terminer.
- Deux tests de `ElementsDuPont.tck-2984.test.tsx` affirmaient « envoyée » sur le seul succès de l'appel ;
  `InvitationAuPont.test.tsx` les remplace, sur le contexte relu.
- Ablation : `InvitationsDuPont` d'avant → 1 rouge ; écran d'avant → 6 rouges.
- Le texte `wo` est le français tel quel (wolof en pause).
