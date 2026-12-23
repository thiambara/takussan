---
id: TCK-3175
title: "Un lien d'action qui n'arrive pas se dit à l'agence, se renvoie à la main, et laisse l'ancien vivant"
status: done
phase: P2
family: bug
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-3173]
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
tags: [api, web, messagerie, pont, liens-d-action, pistes, adr-0132]
---

## Contexte

Réf : **P253.08** du fichier de pistes, `validé` par le porteur le 2026-12-23. Critère accordé : V2.

Après un échec tardif, l'écran de l'agence gardait « Lien envoyé à … » ; un lien jamais parti n'affichait rien.
Un nouveau lien révoquait l'ancien avant même d'être envoyé : si l'envoi échouait, la personne n'avait plus aucun
lien. Et l'agence n'avait aucun moyen d'en renvoyer un.

## Décision du porteur

l'écran de l'agence dit le statut réel du lien d'action, échec compris, et lui laisse le renvoyer ; l'ancien lien n'est révoqué qu'une fois le nouveau accepté par le canal, si bien qu'un envoi en échec le laisse vivant ; aucun renvoi ni repli automatique ; tests : échec immédiat, échec tardif, opposition, envoi réussi qui révoque l'ancien (ADR-0132, amendement du 2026-12-23)

## Delta à produire

- [x] La révocation passe de l'émission à l'envoi accepté (`LiensDAction::remplacerLesPrecedents`, appelé par
  `RelaisSortant::tracer`) ; un SMS retenu pour la nuit ne remplace l'ancien lien qu'à son départ.
- [x] `action_links`, un par destinataire (`user_id`, `status`, `resendable`, instants), remplace `action_link`, qui ne
  portait que le dernier lien du message.
- [x] `POST /api/conversations/{conversation}/pont/liens` : le renvoi, sous la garde et le limiteur de l'invitation.
- [x] Écran : le statut du relais sous la carte ou l'événement, et « Renvoyer le lien ».
- [x] Tests : `EchecEtRenvoiDuLienTest`, `TraceDuLien.tck-3175.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Échec immédiat : statut `echec`, l'ancien lien ouvre encore.
- [x] AC2 — Échec tardif : l'écran ne dit plus « envoyé » ; rien ne repart tout seul.
- [x] AC3 — Personne opposée : refus à code, rien ne part, l'ancien lien reste vivant.
- [x] AC4 — Renvoi réussi : l'ancien lien rend 410 `action_link.revoked`.
- [x] AC5 — Renvoi réservé au personnel actif du fil ; aucun autre lecteur ne reçoit `action_links`.

## Hors périmètre

- Les anciens liens déjà révoqués par un envoi en échec ne sont pas rétablis.
- `docs/features.md` dit encore qu'un nouveau lien révoque le précédent, sans la condition : pour `/sync-specs`.

## Notes d'implémentation

- Le renvoi ne vaut que pour un lien en `echec` ou `non_envoye`, ni utilisé ni révoqué, dont le geste est encore
  attendu. Un compte bloqué rend `pont.unreachable`, comme quelqu'un que rien ne joint : l'agence ne lit pas qu'il est
  bloqué.
- **L'événement de visite ne s'affiche pas en carte chez l'agent** (il n'attend pas SON geste) : la trace n'y était
  jamais rendue. Elle l'est maintenant sous la ligne de l'événement, et sous une suite repliée pour les seuls échecs.
- Un lien plus ancien resté vivant et utilisé l'emporte dans la trace : le geste est fait.
- Les textes neufs portent en `wo` le français tel quel.
- Ablations : révoquer sans attendre l'accord du canal 2 rouges ; ne rien révoquer 2 ; renvoi sans condition 1 ;
  à l'écran, « envoyé » malgré l'échec 1.
