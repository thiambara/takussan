---
id: TCK-3451
title: "Un reversement que personne ne peut approuver le dit, sur sa fiche et dans les réglages du seuil"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3209, TCK-3331]
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#28-payout-"
  adr:
    - "docs/adr/0039-les-sorties-d-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-293--contrôles-à-deux-personnes-quand-lune-des-deux-nest-plus-là"
tags: [api, front, payouts, pistes]
---

## Objectif utilisateur

Le personnel d'une agence sait qu'un reversement en attente n'a plus d'approbateur possible, et comment le débloquer.

## Contexte

Réfs : **P293.02** et **P293.03** du fichier de pistes. Même cause et même correctif : l'ensemble des approbateurs d'un reversement, préparateur et bénéficiaire exclus, est vide, et aucun écran ne le dit.

## Décision du porteur (déléguée)

P293.02 :

> l'écran dit qu'il ne reste personne pour approuver, à deux endroits, sans toucher à la règle ni au seuil : 1) sur la fiche d'un reversement `awaiting_approval`, l'API rend un drapeau `no_approver_left`, vrai quand `PayoutApprovers::holders`, moins le préparateur et le bénéficiaire, est vide ; il n'est rendu qu'au personnel de l'agence qui tient `payouts.create`, jamais au bénéficiaire, et pas dans les listes ; la fiche écrit alors « Aucun autre membre de l'agence ne peut approuver ce reversement aujourd'hui. Nommez un second administrateur ou déléguez ce rôle. », à la place de « un autre membre doit l'approuver » ; si le lecteur est le préparateur, qu'il peut lui-même approuver, que le reversement va à un bailleur et qu'un autre membre que le bénéficiaire tient `payouts.create`, elle ajoute « Vous pouvez aussi l'annuler et le faire préparer par un autre membre : vous l'approuverez. » ; 2) dans les réglages de l'agence, sous le seuil actif, quand `holders` compte moins de deux personnes, « Il ne reste qu'une personne habilitée à approuver : ce qu'elle prépare au-dessus du seuil ne peut être approuvé par personne. Nommez un second administrateur ou déléguez ce rôle. », rendu à qui lit déjà le seuil ; ni refus, ni avis envoyé, ni geste neuf ; tests : second approbateur suspendu ou retiré → drapeau et phrases présents, deux approbateurs → absents, bénéficiaire → drapeau absent ; reste : l'avertissement au retrait et à la suspension du dernier second approbateur

P293.03 :

> le drapeau `no_approver_left` de P293.02 couvre ce cas : il se calcule par reversement, approbateurs de l'agence moins le préparateur et le bénéficiaire (`beneficiaryUserId()`) ; dès la création d'un reversement `awaiting_approval` que personne ne pourra approuver, sa fiche le dit avec les phrases et les conditions décidées pour P293.02 ; la création reste acceptée et l'activation du seuil ne change pas ; tests : deux administrateurs dont l'un est le bailleur payé → drapeau vrai pour le préparateur, un troisième administrateur → faux, le bailleur payé ne reçoit pas le drapeau ; reste : le dire avant la création, dans la préparation du reversement

## Contraintes strictes (métier)

- La règle des quatre yeux (ADR-0039 § 4), le seuil et la création d'un reversement ne changent pas.
- Le constat n'est jamais rendu au bénéficiaire.

## Delta à produire

- [x] `PayoutApprovers::othersFor()` : les approbateurs d'un reversement, préparateur et bénéficiaire exclus ; l'avis « à approuver » le lit aussi.
- [x] Fiche d'un reversement en attente : `no_approver_left` et `other_preparer_available`.
- [x] Fiche d'une agence : `payout_approver_missing`, avec le seuil et sous sa condition de lecture.
- [x] Les trois phrases, dans `PayoutDetailDialog` et `SectionRegles`.

## Critères d'acceptation

- [x] AC1 — Second approbateur suspendu : drapeau vrai et phrase affichée ; deux approbateurs : ni l'un ni l'autre.
- [x] AC2 — Deux administrateurs dont l'un est le bailleur payé : vrai pour le préparateur dès la création, faux avec un troisième administrateur, absent pour le bailleur.
- [x] AC3 — La sortie « annuler et faire préparer par un autre membre » n'est dite qu'au préparateur qui approuverait, pour un reversement au bailleur, s'il existe un autre préparateur que ce bailleur.
- [x] AC4 — Le constat est absent des listes, des autres statuts et d'un lecteur sans `payouts.create`.
- [x] AC5 — Réglages : l'avertissement sort sous un seuil actif que moins de deux personnes tiennent.

## Reste à faire

- P293.02 : l'avertissement au retrait et à la suspension du dernier second approbateur.
- P293.03 : le dire avant la création, dans la préparation du reversement.

## Hors périmètre

- Un compte bloqué compté comme approbateur : P293.01 (TCK-3449), que ce calcul suit par `PayoutApprovers::holders()`.

## Notes d'implémentation

- La troisième sortie ne se calcule pas à l'écran : le front ne sait pas qui d'autre tient `payouts.create`. D'où un second drapeau, `other_preparer_available`.
- Les textes `wo` portent le français (wolof en pause).
- Ablations, au moins un rouge chacune : bénéficiaire non exclu, garde du lecteur retirée, condition « bailleur » retirée, condition « l'approuverait » retirée, constat rendu en liste d'agences.
