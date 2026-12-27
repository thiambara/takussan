---
id: TCK-3495
title: "Un toast d'erreur reste jusqu'à sa fermeture, et un même refus ne s'empile pas"
status: done
phase: P2
family: evolution
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#23-notifications"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-287--échecs-dits-par-un-toast-seul-pendant-quun-dialogue-ou-une-feuille-reste-ouvert"
tags: [front, toast, accessibilite, design, pistes]
---

## Objectif utilisateur

La personne dont un geste échoue a le temps de lire pourquoi, au clavier comme à la souris.

## Contexte

Réf : **P287.07**. Tous les toasts partaient après cinq secondes, erreurs comprises, et sous un dialogue la touche Tab ne
les atteint pas. P287.03 et P287.06, attendues d'abord, sont faites (TCK-3409, TCK-3411). La règle est écrite dans
`docs/design-guidelines.md` (« Toast, partout », D8).

**Décision du porteur** : « après P287.03 et P287.06, les toasts d'erreur restent jusqu'à leur fermeture (`timeout: 0` par défaut pour le type `error`), partout ; les autres types gardent leur durée ; F6 ne s'annonce pas à l'écran ; un même refus répété ne s'empile pas ; tests : erreur encore là après 60 s et fermable, succès parti à son terme ; spec : `docs/design-guidelines.md` (D8), écrite ou amendée par la session »

## Contrat de données

Aucun.

## Direction UX / Artistique

Le toast ne change ni de forme ni de texte ; seule la durée d'une erreur change.

## Contraintes strictes (métier)

- Le réglage est commun (`useToast`) : aucun appelant ne change. Une durée demandée l'emporte.
- Un même refus, titre et détail identiques, reprend le toast déjà là.
- Une erreur à l'écran se ferme toujours.

## Delta à produire

- [x] `useToast().add` : durée et identité des toasts d'erreur.
- [x] `Toaster` : au-delà de trois toasts, les plus anciens se cachent.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Une erreur est là après 60 s, et se ferme par sa croix.
- [x] AC2 — Succès, information et avertissement partent à leur terme.
- [x] AC3 — Le même refus deux fois : un seul toast ; un autre refus : deux ; fermé, il se redit.

## Hors périmètre

- Fermer une erreur quand le geste réussit ensuite : elle reste jusqu'à sa fermeture, comme décidé.

## Notes d'implémentation

- base-ui rend inertes les toasts au-delà de trois, sans les cacher : une erreur qui reste serait à l'écran sans pouvoir se
  fermer. Elle se cache et revient quand un autre toast part.
- L'identité se tire des textes, pas de la liste des toasts : un geste asynchrone tient une liste périmée. Un titre qui
  n'est pas du texte n'en reçoit pas.
- Mesuré au navigateur (banc temporaire retiré, 1440 × 900, vraie coque de `/app`) : deux refus identiques, un toast, encore
  là après 8 s ; trois succès le cachent, il revient 7 s plus tard et se ferme.
- Ablation : la durée retirée, 1 rouge ; l'identité retirée, 1 ; le retrait au-delà de trois, 1.
