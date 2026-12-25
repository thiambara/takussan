---
id: TCK-3586
title: "Le bouton qui confirme un dialogue garde le focus pendant l'envoi et après un refus"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3584]
blocks: []
spec_refs:
  features:
    - "docs/features.md#28-internationalisation--préférences"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-306--le-focus-clavier-après-un-geste"
tags: [front, accessibilite, clavier, pistes]
---

## Objectif utilisateur

Au clavier, on réessaie une suppression refusée sans avoir à retrouver le bouton.

## Contexte

Réf : **P306.07** du fichier de pistes. Suite de TCK-3413, qui n'avait repris que cinq surfaces. L'attribut d'attente de `Button` est posé par TCK-3584.

## Contraintes strictes (métier)

- Pendant l'envoi, le bouton reste inerte et d'aspect désactivé : un seul envoi part.
- Les boutons qui ne demandent pas l'attribut ne changent pas ; aucun texte neuf.

## Delta à produire

- [x] Supprimer un document ; archiver, dépublier et supprimer un bien ; annuler une invitation et effacer les invitations expirées : le bouton qui confirme dit son attente par `enAttente`.
- [x] Un relevé des boutons de confirmation encore en `disabled` seul pendant l'envoi, qui ne peut que descendre.

## Critères d'acceptation

- [x] AC1 — Pendant l'envoi, le bouton est `aria-disabled`, sans `disabled`, et un second appui n'envoie rien.
- [x] AC2 — Après un refus, il est de nouveau actif, dans le dialogue resté ouvert.
- [x] AC3 — Un dialogue neuf dont le bouton de confirmation porte `disabled` pendant l'envoi fait rougir le relevé.

## Hors périmètre

- Les autres dialogues que nomme le relevé.
- Les boutons d'envoi placés hors du pied d'un dialogue.

## Reste à faire

- les boutons de confirmation des 46 fichiers que nomme le relevé `attente-focalisable.test.tsx`

## Notes d'implémentation

- Le relevé lit le pied des dialogues et des feuilles (`…Footer`) : un bouton d'envoi placé ailleurs ne s'y voit pas.
- Ablation : la suppression d'un bien remise en `disabled`, 3 rouges, plus un par cascade (le geste resté en vol passe au test suivant).
- « Annuler » de la suppression d'un document garde l'ancien échec à la réouverture : défaut antérieur, laissé hors du lot.
