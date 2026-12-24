---
id: TCK-3414
title: "Police du navigateur agrandie : la messagerie garde sa liste et son retour"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: [TCK-3416]
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-288--téléphone-couché-et-tablette"
tags: [front, messagerie, accessibilite, responsive, pistes]
---

## Objectif utilisateur

Une personne qui a agrandi la police de son navigateur retrouve ses conversations et passe de l'une à l'autre.

## Contexte

Réf : **P288.01** du fichier de pistes. La page choisissait « bureau » en pixels, la mise en page en `rem` : entre les deux seuils, la liste faisait 0 px de haut et rien ne ramenait à elle.

## Contraintes strictes

- Rien ne change à la police d'usine (16 px).

## Delta à produire

- [x] Les seuils `lg` et `xl` de la messagerie (page, fil, en-tête du fil, brouillon) en `rem`, écrits une fois.
- [x] Garde : aucun fichier neuf ne lit un seuil d'écran en pixels ; la dette restante est nommée, fichier par fichier.

## Critères d'acceptation

- [x] AC1 — À 24 px de police (1366 et 1440 de large) et à 20 px (1180), un fil ouvert est seul, avec un retour qui rend la liste.
- [x] AC2 — À 24 px de police et 1536 de large, la liste et le fil sont là tous les deux.
- [x] AC3 — À 16 px, la bascule reste entre 1023 et 1024 px.

## Hors périmètre

- Les fichiers nommés par la garde (console, widget, tunnel de réservation, filtres…) : même forme, défaut non mesuré.

## Notes d'implémentation

- Les tests simulaient une fenêtre en pixels seuls, donc ne pouvaient pas voir l'écart : `simulerLaFenetre` prend aussi la police.
- La garde ne lit que des requêtes entières entre guillemets : un `sizes` d'image en pixels n'en est pas une.
