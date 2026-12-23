---
id: TCK-3171
title: "Le pont écrit au numéro qui a accepté ou écrit en dernier, et un STOP vaut pour toute la personne"
status: done
phase: P2
family: bug
estimate: M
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
    - "docs/models-spec.md#136-actionlink-"
  adr:
    - "docs/adr/0132-le-pont-whatsapp-et-sms-relaie-le-fil-et-les-liens-d-action-font-un-geste.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-253--pont-whatsapp-et-sms-et-liens-daction"
tags: [api, messagerie, pont, whatsapp, rgpd, pistes, adr-0132]
---

## Contexte

Réf : **P253.04** du fichier de pistes, `validé` par le porteur le 2026-12-23. Critère accordé : V3.

L'accord et l'opposition se tiennent par numéro, mais « jointe » se jugeait par compte et l'envoi prenait
`users.phone` : la réponse à qui écrit de son second numéro partait au principal, un numéro neuf héritait de
l'accord de l'ancien, et un STOP du second numéro n'arrêtait rien.

## Décision du porteur

un relais, un lien d'action et un code de signature partent au numéro de l'invitation acceptée ou, s'il est plus récent, à celui du dernier message reçu de la personne, jamais d'office au numéro principal ; un numéro principal remplacé après l'accord n'hérite pas de l'accord : la personne redevient à inviter ; un STOP reçu d'un de ses numéros arrête le pont pour toute la personne (tous ses numéros), jusqu'à un START ou un nouvel accord ; tests : second numéro, numéro remplacé, STOP depuis le second numéro (ADR-0132, amendement du 2026-12-23)

## Delta à produire

- [x] `PersonneDuPont` : le numéro où écrire à une personne, et son opposition, en lots.
- [x] Le relais, le lien d'action, l'invitation, le bloc `pont` du contexte, le SMS reporté et le résumé du lundi
  par le pont le lisent. Le code de signature suit le numéro du lien.
- [x] `JointsParLePont` : n'est joint que qui l'est par un numéro que son compte porte encore.
- [x] Un STOP ou un START reçu se trace sous `purpose = stop` ou `start`, avec le compte ; l'avis va aux fils de la
  personne, et non aux seuls fils du numéro qui l'a envoyé.
- [x] Tests : `NumeroDeLaPersonneTest`.

## Critères d'acceptation

- [x] AC1 — Elle écrit depuis son second numéro : la réponse et le lien y partent.
- [x] AC2 — Accord au principal, puis message du second, puis du principal : chaque envoi suit le plus récent.
- [x] AC3 — Principal remplacé après l'accord : rien ne part, la personne est à inviter ; l'invitation va au neuf.
- [x] AC4 — STOP depuis le second numéro : ni relais, ni lien, ni invitation, jusqu'à un START ou un nouvel accord ;
  le retrait de ce numéro et l'effacement à 90 jours ne le lèvent pas.

## Hors périmètre

- Les notifications WhatsApp hors du pont : leur opposition reste tenue par numéro (`whatsapp_contacts`).
- Le résumé du lundi garde le numéro principal vérifié, celui de sa préférence ; seul le STOP le concerne ici.
- `docs/models-spec.md` § 134 ne nomme pas les deux valeurs neuves de `purpose` (`stop`, `start`) : pour `/sync-specs`.

## Notes d'implémentation

- **« Nouvel accord »** : l'invitation est refusée à une personne opposée. Le seul nouvel accord possible est donc le
  bouton d'une invitation, touché APRÈS le STOP, depuis un numéro qui n'est pas lui-même opposé. La règle d'avant tient
  pour le numéro opposé : seul START le rouvre.
- Une personne qui n'a jamais accepté (jointe pour avoir écrit) redevient à inviter 90 jours après son dernier message :
  son numéro est effacé des relais, et le pont ne le devine pas.
- `test_l_effacement_des_numeros_ne_change_qui_est_joint_pour_personne` donnait au locataire le numéro du bailleur :
  chacun y accepte désormais par le sien.
- Aucune migration : `purpose` est une chaîne libre. Un STOP reçu avant le déploiement n'a pas de ligne `stop` ; il se
  lit alors sur l'état du numéro, tant que le compte le porte.
- Ablations : numéro principal remis → 3 rouges ; opposition de la personne retirée → 2 ; état joint sans numéro → 1.
