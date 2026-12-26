---
id: TCK-3932
title: "Portefeuille de crédits : le motif et le détail se lisent à toutes les largeurs"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3930]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-338--police-agrandie-dans-la-console-la-réservation-lonboarding-et-app-avec-des-données"
tags: [front, console, super-admin, credits, accessibilite, responsive, pistes]
---

## Objectif utilisateur

Un opérateur lit le motif d'un mouvement de crédits et le détail du journal sur une tablette ou un petit portable.

## Contexte

Réf : **P338.03** du fichier de pistes. À 768 et 1024 px, le panneau « Ajuster le solde » se posait à droite de tables à largeurs fixes : la colonne sans largeur, « Motif » ou « Détail », tombait à rien, et aucun défilement ne la rendait.

## Décision du porteur (déléguée)

sous `xl` (80 rem), le panneau « Ajuster le solde » passe sous les tables et prend toute la largeur, comme celui des reversements ; dès `xl`, les deux colonnes et les 20 rem du panneau restent telles quelles ; les tables des lots, de l'historique et du journal reçoivent une largeur minimale de 36 rem et défilent dans leur conteneur en dessous ; à 1280 px et à la police normale, rien ne change ni ne défile ; le seuil du téléphone passe à `REQUETE_SOUS_MD`, ici si P338.04 ne l'a pas déjà fait, et le panneau reste absent du téléphone ; à relever au navigateur à 768, 1024 et 1280 px à 16 px de police, et à 1366 px à 24 : « Motif » et « Détail » se lisent, et la page ne défile pas en largeur

## Contraintes strictes

- À 1280 px et plus, police d'usine, rien ne bouge : panneau de 320 px à droite.
- La page ne défile jamais en largeur ; la table défile dans son conteneur si la place manque (ADR-0106 § 4).

## Delta à produire

- `Portefeuille.tsx` : panneau à droite dès `xl` seulement, dessous avant ; largeur minimale de `36rem` pour les lots, l'historique et le journal.
- `AjusterLeSolde.tsx` : largeur de `20rem` dès `xl`.

## Tests

`credits.test.tsx`, cas « P338.03 (TCK-3932) » : rouge avant le correctif, vert après.

## Hors périmètre

Les autres tables à largeurs fixes de la console : angle 380.

## Notes d'implémentation

Largeur utile de « Motif » / « Détail », en px, relevée au navigateur (vrais composants rendus par Vitest, CSS compilé, Chrome sans fenêtre, police du profil réglée ; Arial, pas la police du site) :

| Fenêtre / police | Avant | Après |
|---|---|---|
| 768 / 16 | −24 / −24 | 134 / 198 |
| 1024 / 16 | −22 / −22 | 158 / 222 |
| 1280 / 16 | 73 / 137 | 73 / 137 |
| 1366 / 24 | −36 / −4 | 416 / 512 |

À 1366 px et 24 px de police, `xl` (80 rem) n'est pas atteint : le panneau passe dessous.
