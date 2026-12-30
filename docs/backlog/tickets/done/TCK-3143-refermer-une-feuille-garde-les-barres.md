---
id: TCK-3143
title: "Refermer une feuille laisse les barres du téléphone dans leur état"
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
    - "docs/features.md#19-état-des-lieux--inventaires"
  adr:
    - "docs/adr/0134-au-telephone-la-page-de-app-defile-et-ses-barres-s-effacent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-259--espace-au-téléphone-de-app"
tags: [front, mobile, coque, pistes, adr-0134]
---

## Objectif utilisateur

Qui referme une feuille retrouve l'en-tête et la barre d'onglets comme il les avait laissés.

## Contexte

Réf : **P259.07** du fichier de pistes.

Une feuille ouverte pose un verrou qui ramène le défilement du document à 0, puis le rend. Le crochet d'effacement lit
ces deux sauts comme des gestes : le retour efface les barres. L'ADR-0134 § 3 ne les efface qu'au défilement vers le
bas ou au repos.

## Contraintes strictes (métier)

- Un vrai défilement, et le départ au repos après 2,5 s, gardent leurs seuils.
- Le site public lit le même crochet : il reçoit la même correction.

## Delta à produire

- [x] L'effacement ignore le défilement que produit le verrou, à la pose comme à la levée.
- [x] Test avec le vrai verrou, barres visibles puis barres effacées.

## Critères d'acceptation

- [x] AC1 — Barres visibles, ouvrir puis refermer une feuille les laisse visibles.
- [x] AC2 — Barres effacées, elles le restent, feuille ouverte comme refermée.
- [x] AC3 — Après la fermeture, les barres visibles repartent au repos, et un défilement de plus de 40 px les efface.

## Hors périmètre

- Les écrans pleins sans pastille (P259.06).

## Notes d'implémentation

- Le verrou est reconnu par l'attribut qu'il publie déjà. Lire seulement `positionVerticale()` ne suffisait pas :
  verrou posé, le document n'a plus de hauteur, la position passe pour le bas de page et des barres effacées revenaient.
- Relevé dans Chrome sans fenêtre (banc temporaire, les deux crochets réels, page à 600 px, 390 × 844 et 360 × 740) :
  200 ms après la fermeture, les barres étaient effacées ; elles restent visibles, puis partent au repos.
- Ablation : sans la garde du verrou, deux tests rougissent ; sans la position réelle à l'abonnement, le troisième.
