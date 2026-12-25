---
id: TCK-3584
title: "Le bouton d'un menu garde le focus pendant l'envoi du geste choisi"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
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

Au clavier, on choisit un geste dans le menu d'une ligne et on continue depuis cette ligne, sans repartir du haut de la page.

## Contexte

Réf : **P306.01** du fichier de pistes. Le bouton du menu portait `disabled` pendant l'envoi : le menu, en se fermant, ne pouvait plus lui rendre le focus. La forme du remède est celle de TCK-3413.

## Contraintes strictes (métier)

- Pendant l'envoi, le bouton reste inerte : ni souris, ni clavier ne rouvre le menu, et aucun second geste ne part.
- L'aspect désactivé d'aujourd'hui ne change pas ; aucun texte neuf.

## Delta à produire

- [x] `Button` : un attribut facultatif qui dit l'attente, pose `aria-disabled` et garde le bouton focalisable.
- [x] Le déclencheur de menu porte le même attribut quand il ne rend pas un `Button`.
- [x] Les huit menus que cite la piste : tâches, bien (ligne et en-tête), « Ma journée », membres d'un groupe, alertes, rapprochement, site du radar.
- [x] Un relevé qui refuse un déclencheur de menu neuf en `disabled`.

## Critères d'acceptation

- [x] AC1 — Geste choisi, réponse en attente : le bouton du menu est `aria-disabled`, sans `disabled`, et c'est le même élément qu'avant.
- [x] AC2 — Pendant l'attente, clic, Entrée, Espace et flèche bas n'ouvrent rien ; après la réponse, le menu se rouvre.
- [x] AC3 — Un bouton désactivé pour une autre raison que l'attente garde `disabled`.

## Hors périmètre

- La ligne qui quitte la liste après le geste (P306.04).
- Les menus de langue, d'export du journal d'audit et de pièce jointe, que la piste ne cite pas.

## Notes d'implémentation

- jsdom garde le focus sur un bouton `disabled` : les tests jugent l'attribut, et le focus a été vérifié au banc, dans Chrome, sur les primitives (avant : Tab repart du haut ; après : du bouton).
- `Menu.Trigger` ignore `focusableWhenDisabled`. C'est donc le bouton rendu qui le porte et qui arrête les gestes ; il est rendu avant l'attente aussi, sans quoi l'élément serait remonté et le focus perdu.
- Ablations : `Button` sans `focusableWhenDisabled`, 2 rouges ; le déclencheur nu, 1 ; un menu remis en `disabled`, 1.
