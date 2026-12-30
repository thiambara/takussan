---
id: TCK-3493
title: "Le toast se pose au-dessus du pied d'une feuille ou d'un panneau ouvert"
status: done
phase: P2
family: bug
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
tags: [front, toast, design, pistes]
---

## Objectif utilisateur

La personne dont le geste est refusé depuis un panneau voit encore le bouton à refaire.

## Contexte

Réf : **P287.02**. Dès `md`, les boutons d'une `FeuilleDuBas` ou d'un `PanneauDroit` sont en bas à droite, là où le toast
se pose, et il passe devant. La règle est écrite dans `docs/design-guidelines.md` (« Toast, partout », D8).

**Décision du porteur** : « le toast se relève de la hauteur mesurée du pied d'une feuille ou d'un panneau tant qu'il est ouvert, par une variable à part ajoutée à `--toast-bas`, comme pour la barre d'action ; surfaces sans pied inchangées ; tests : pied monté puis démonté → la variable change puis revient ; mesure au navigateur à 390 et 1440 px, dans `/app` ; spec : `docs/design-guidelines.md` (D8), écrite ou amendée par la session »

## Contrat de données

Aucun.

## Direction UX / Artistique

La place du toast ne change que tant qu'une surface à pied est ouverte ; il garde son écart au-dessus d'elle.

## Contraintes strictes (métier)

- La hauteur est mesurée, et suivie quand le pied grandit.
- Une surface sans pied, ou un dialogue centré, ne change rien.
- Deux surfaces l'une sur l'autre : le pied du dessus compte ; sa fermeture rend la place à celui du dessous.

## Delta à produire

- [x] `ui/pied-de-surface.tsx`, employé par les neuf surfaces à pied fixe.
- [x] `--pied-de-surface-hauteur` ajoutée une fois aux six formules de `--toast-bas`.
- [x] Tests, et mesure au navigateur.

## Critères d'acceptation

- [x] AC1 — Pied monté : la variable vaut sa hauteur ; démonté : elle disparaît.
- [x] AC2 — À 1440 px dans `/app`, le bouton du panneau est sous le pointeur, toast levé.
- [x] AC3 — Surface sans pied et dialogue centré : toast à la même place qu'avant.

## Hors périmètre

- Les boutons qui défilent avec le contenu (invitations d'un bailleur et d'un prestataire) ne sont pas un pied : leur
  place dépend du défilement, et leurs refus se disent déjà dans la feuille (P287.01, P287.03).

## Notes d'implémentation

- Banc temporaire (retiré) : vraie coque de `/app` sous `next dev`, API doublée, Chrome sans fenêtre. À 1440 × 900, bouton
  de 857 à 889 : toast de 819 à 878 sans la variable, de 764 à 823 avec elle. À 390 × 844, bouton de 788 à 832 : toast de
  698 à 764, puis de 629 à 695. Au téléphone, la barre d'onglets relevait déjà le toast au-dessus d'un pied d'une ligne ;
  il fallait un pied plus haut, ou une page sans onglets, pour qu'il le couvre.
- Ablation : avant le correctif, 6 rouges ; sans l'exception du dialogue centré, 1 ; sans la pile des pieds, 1.
