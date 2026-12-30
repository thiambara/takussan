---
id: TCK-3101
title: "L'accord donné au pont vaut pour tous les fils où la personne est invitée, et leurs messages en attente partent"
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
tags: [api, messagerie, pont, whatsapp, pistes, adr-0132]
---

## Objectif utilisateur

La personne invitée dans plusieurs fils accepte une fois, et reçoit ce que l'agence lui a écrit dans
chacun d'eux.

## Contexte

Réf : **P253.03** du fichier de pistes, `retenu · autonome` (A1 : ADR-0132 § 3, l'accord « vaut pour ce
numéro, pas pour un fil », et les messages en attente « partent à l'accord »).

L'accord ne marquait que l'invitation touchée : dans l'autre fil, le relais rejugeait la personne « en
attente » et y laissait le message. « Joindre » de nouveau dans ce fil la joignait d'emblée, sans faire
partir ce message.

## Contraintes strictes (métier)

- L'accord ne s'étend qu'aux invitations du **même compte**, au **même numéro**, sur le **même canal**.
- Un avis `pont.accord` par fil, et les liens d'action que ce fil attend, comme pour l'invitation touchée.
- Aucune migration.

## Delta à produire

- [x] `AccordDuPont::lire` : accepte aussi les invitations encore sans réponse (`envoye`, `remis`, `lu`)
      de ce compte à ce numéro.
- [x] `InvitationsDuPont::joindre` : la branche « joint d'emblée » vide l'attente.
- [x] Tests dans `RelaisSortantTest`.

## Critères d'acceptation

- [x] AC1 — Invitée dans A et B, un message en attente dans chacun, accord dans A : jointe dans les deux,
      les deux messages partent, un avis par fil ; un autre compte invité reste en attente.
- [x] AC2 — « Joindre » dans un fil qui joint d'emblée fait partir le message qui y attendait.
- [x] AC3 — Réinvitée dans le même fil, elle peut toucher le bouton de la première invitation ; un seul avis.

## Hors périmètre

- La fiche sans compte invitée dans deux salles : accepter dans l'une crée le compte, l'autre salle ne la
  compte pas encore parmi ses membres (lu dans `AccordDuPont::compteDeLaFiche`, non mesuré).
- Devenir jointe en écrivant par WhatsApp, sans bouton (P253.10).
- Le numéro auquel le relais écrit (P253.04, au porteur).

## Notes d'implémentation

- Rouge avant correctif : 3 cas. Le troisième (AC3) n'était pas dans la piste : `JointsParLePont` lit la
  dernière invitation du fil, donc accepter la première laissait « en attente ». Même cause, même correctif.
- Ablations : filtre du canal retiré → 1 rouge ; filtres du compte et du numéro retirés → 1 rouge.
- L'attente se vide pour tous les fils du compte : le job rejuge chacun, et remet en attente
  là où la personne n'est pas jointe.
