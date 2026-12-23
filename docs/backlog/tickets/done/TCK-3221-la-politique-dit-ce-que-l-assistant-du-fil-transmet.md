---
id: TCK-3221
title: "La politique de confidentialité dit ce que l'assistant d'une conversation transmet"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-3215, TCK-3217, TCK-3219]
blocks: []
spec_refs:
  features:
    - "docs/features.md#210-pages-légales-publiques"
    - "docs/features.md#17-communication--messagerie"
  adr:
    - "docs/adr/0131-le-copilote-du-fil-propose-au-personnel-et-n-envoie-rien.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-261--copilote-du-fil-et-services-dia"
tags: [front, legal, copilote, ia, donnees-personnelles, pistes, adr-0131]
---

## Objectif utilisateur

Une personne qui lit la politique sait que des messages partent d'office et qu'un enregistrement audio est transmis.

## Contexte

Réf : **P261.10** du fichier de pistes. Le texte disait « à la demande » et « aucune pièce jointe n'est transmise ».

## Décision du porteur

> corriger la politique de confidentialité, sans changer le fonctionnement : elle dit que des messages récents partent aussi d'office à l'ouverture d'un fil (résumé, promesses), et que l'audio d'une note vocale part pour être transcrit ; en français et en anglais, le wolof reprenant le français ; à livrer avant que le rôle `transcription` soit affecté

## Contraintes strictes (métier)

- Le texte décrit le code, rien de plus.
- La version des documents ne bouge pas ici : l'avancer est une décision du porteur (cf. « Reste à faire »).

## Delta à produire

- [x] `privacy.ts` § 4.3, en français et en anglais.
- [x] Test : `textes.test.ts`.

## Critères d'acceptation

- [x] AC1 — L'envoi d'office est dit, avec le seuil de 10 messages non lus lu sur la constante du code.
- [x] AC2 — L'audio transmis tel quel est dit ; « aucune pièce jointe » a disparu.
- [x] AC3 — Les liens et la question sont dits masqués (TCK-3215, TCK-3217), et la transcription effacée à 30 jours (TCK-3219).

## Reste à faire

- Avancer la date de version des trois documents, avant la promotion : `VERSION_DOCUMENTS` (`editeur.ts`),
  `PublishReadiness::TERMS_VERSION`, et les cinq dates de `textes.test.ts`. Deux raisons de ne pas le faire ici :
  - la dernière avance (TCK-3024, `f8a0ba878`) était une décision du porteur, dont il avait accepté l'effet sur l'acceptation
    des conditions ;
  - une date en « décembre » ou « août » porte un accent, que `check:i18n` prend pour un libellé en dur. Il faut une
    exception dans `takussan-web/scripts/i18n-exceptions.mjs`, chemin fermé à l'implémenteur.

## Hors périmètre

- Le fonctionnement de l'assistant, et l'affectation du rôle `transcription`.
- La relecture par un avocat, déjà attendue pour les trois documents (`src/content/legal/README.md`).

## Notes d'implémentation

- Le texte wolof est vide à dessein : la page y affiche le français, rien à écrire.
- Ablation : avec l'ancien texte, les trois tests neufs rougissent (relevé avant le correctif).
