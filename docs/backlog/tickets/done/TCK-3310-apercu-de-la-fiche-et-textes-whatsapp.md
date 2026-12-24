---
id: TCK-3310
title: "L'aperçu de la fiche et les textes des contacts disent ce que fait WhatsApp"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-278--ce-que-les-écrans-promettent-dun-numéro-de-téléphone"
tags: [front, i18n, a11y, contact, pistes]
---

## Objectif utilisateur

Un agent voit sa fiche telle qu'elle est en ligne, et personne ne croit écrire au propriétaire quand un autre répond.

## Contexte

Réf : **P278.09** du fichier de pistes, `validé (délégué)`. Critère accordé : V7.

## Décision du porteur (déléguée)

> trois corrections, sans rien révéler de plus ni de moins. (1) L'aperçu ne montre « WhatsApp » que si le numéro est vérifié et `phone_whatsapp === true`, comme la fiche en ligne ; la jauge de complétude garde sa règle, le numéro vérifié seul. (2) `property.contacts.hint` devient « Jusqu’à trois numéros (gardien, voisin…). Ils ne sont révélés qu’au geste « Appeler » ou « WhatsApp ». » et « Up to three numbers (caretaker, neighbour…). They are only revealed with “Call” or “WhatsApp”. ». (3) `contact.whatsapp.aria` devient « Contacter via WhatsApp à propos de {title} » et « Contact on WhatsApp about {title} ». Textes `wo` inchangés ; le numéro que vise le bouton ne change pas. Tests : aperçu d'un agent au numéro vérifié sans WhatsApp → pas de bouton, avec WhatsApp → bouton ; nom accessible du bouton de l'annonce sans « propriétaire »

## Contrat de données

`phone_whatsapp` de `/api/auth/me`, déjà servi. Aucune ressource de l'API ne change.

## Direction UX / Artistique

Les mêmes textes et le même aperçu, aux mêmes places.

## Delta à produire

- [x] L'aperçu exige un numéro vérifié et `phone_whatsapp === true` pour montrer « WhatsApp ».
- [x] `property.contacts.hint` et `contact.whatsapp.aria`, en `fr` et en `en`.
- [x] Tests de l'aperçu, de la page qui le nourrit, de l'aide et du nom accessible.

## Critères d'acceptation

- [x] AC1 — Numéro vérifié sans WhatsApp → pas de bouton dans l'aperçu ; avec WhatsApp → bouton.
- [x] AC2 — La jauge compte le numéro vérifié seul.
- [x] AC3 — Le nom accessible du bouton de l'annonce ne nomme plus le propriétaire.
- [x] AC4 — L'aide des contacts sur place nomme les deux gestes.

## Hors périmètre

- Les textes `wo`, inchangés (wolof en pause) : ils gardent l'ancienne formulation, à reprendre avec lui.
- Le numéro que vise le bouton WhatsApp.

## Notes d'implémentation

- Ablations, chacune remise : aperçu jugé sur le numéro vérifié seul → 1 rouge ; sur la seule déclaration → 1 ;
  `phone_whatsapp` jamais répondu compté comme « oui » → 2 ; anciens textes → 4.
