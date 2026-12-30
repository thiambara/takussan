---
id: TCK-3260
title: "Un message sans compte refusé le dit dans le dialogue"
status: done
phase: P1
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
  adr:
    - "docs/adr/0133-une-mesure-de-la-fenetre-et-le-mode-saisie-des-formulaires-plein-ecran.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-270--site-public-au-téléphone-pendant-la-saisie"
tags: [front, mobile, ui, pistes, adr-0133]
---

## Objectif utilisateur

Le visiteur dont le message n'est pas parti le voit, et sait pourquoi, sans fermer le clavier.

## Contexte

Réf : **P270.03** du fichier de pistes.

Le dialogue de contact restait ouvert sur un refus, et la raison n'était écrite que dans un toast, affiché sous le
clavier. ADR-0133 § 14.

## Décision du porteur

> le refus de l'envoi se dit dans le dialogue, au-dessus du bouton, annoncé aux lecteurs d'écran, avec les textes d'aujourd'hui ; ce dialogue ne lève plus de toast pour un refus, et la saisie est gardée ; en plus, `--toast-bas` ajoute `--clavier` en saisie, dans toute l'application ; tests : refus de l'API → raison lue dans le dialogue, aucun toast d'échec, champs gardés ; le succès ne change pas ; spec : ADR-0133, amendée par la session

## Delta à produire

- [x] Le refus se dit dans le dialogue, au-dessus du bouton, annoncé (`role="alert"`), avec les textes d'aujourd'hui.
- [x] Plus de toast pour un refus dans ce dialogue ; le toast de succès reste.
- [x] `--toast-bas` ajoute `--clavier`, dans toute l'application.
- [x] `docs/design-guidelines.md` : la place du toast en saisie.

## Critères d'acceptation

- [x] AC1 — Refus de l'API : la raison est lue dans le dialogue, aucun toast ne la porte, les champs sont gardés.
- [x] AC2 — Un nouvel essai, ou la fermeture du dialogue, efface le refus.
- [x] AC3 — Un toast levé pendant une saisie se pose au-dessus du clavier.

## Hors périmètre

- Les autres formulaires qui disent leur refus par un toast.

## Notes d'implémentation

- Un envoi par la touche du clavier part d'un champ, le bouton hors de vue : le refus est ramené en vue quand il apparaît.
- `FormGlobalError` s'importe par son fichier : le barrel `@/components/forms` ferait entrer react-hook-form dans les pages publiques.
- Le terme `--clavier` est dans chacune des six formules de `--toast-bas`, pas seulement dans une règle de saisie : il vaut 0 sans clavier mesuré. Trois tests comparaient ces formules au caractère près, ils suivent.
- Banc temporaire, retiré : bas du toast à 828 sans clavier (390 × 844), à 492 pour un clavier à 508.
