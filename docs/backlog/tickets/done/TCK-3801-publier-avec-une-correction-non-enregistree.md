---
id: TCK-3801
title: "Fiche d'un bien : « Publier » et « Dupliquer » demandent quoi faire d'une correction non enregistrée"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-331--gestes-offerts-à-côté-dune-saisie-non-enregistrée"
tags: [front, saisie, pistes]
---

## Objectif utilisateur

Publier une annonce qu'on vient de corriger met la correction en ligne, ou dit clairement qu'elle n'y est pas.

## Contexte

Réf : **P331.05** du fichier de pistes ; règle : [ADR-0154](../../../adr/0154-une-saisie-non-enregistree-ne-se-perd-pas-en-silence.md). Le menu de l'en-tête ne savait rien du formulaire ; au téléphone, il est monté par la coque, hors de l'arbre de la page.

## Décision du porteur

> formulaire modifié, « Publier » demande « Enregistrer et publier » ou « Publier sans la correction » ; le bien s'enregistre d'abord, sans renvoyer à la liste, et un enregistrement refusé arrête le geste et montre les erreurs ; « Dupliquer » demande « Rester » ou « Dupliquer sans la correction » ; les changements de statut ne changent pas ; sans modification, aucun dialogue ; tests : corriger puis « Enregistrer et publier » → l'enregistrement précède la publication ; enregistrement refusé → aucune publication ; « Dupliquer » puis « Rester » → rien ne part ; textes en `fr` et `en`, texte français en `wo`

## Delta attendu

- [x] `lib/biens/edition-en-cours.ts` : le formulaire modifié se déclare par bien, dans un registre de module lu par `useSyncExternalStore`.
- [x] « Publier » demande « Enregistrer et publier » ou « Publier sans la correction » ; « Dupliquer » demande « Rester » ou « Dupliquer sans la correction ».
- [x] `PropertyForm` : l'enregistrement demandé par l'en-tête reste sur place et remet le formulaire au propre, sans renvoyer à la liste.

## Critères d'acceptation

- [x] Corriger, puis « Enregistrer et publier » : l'enregistrement précède la publication, sans changement de page.
- [x] Enregistrement refusé, par l'API ou par le formulaire : aucune publication, et l'erreur se lit, même depuis « Aperçu ».
- [x] « Dupliquer », puis « Rester » : rien ne part, la correction reste.
- [x] Les changements de statut ne demandent rien ; sans modification, aucun dialogue.

## Hors périmètre

- Les textes `wo` sont le français tel quel (ADR-0066).

## Notes d'implémentation

- Ablations, une par une, chacune 1 rouge sur 9 : retour à `router.push` ; `abouti` jamais posé ; `montrer()` retiré ; publication sans lire le résultat de l'enregistrement.
- Un contexte React ne suffisait pas : la feuille « ⋯ » du téléphone est rendue par la coque.
