---
id: TCK-3851
title: "La liste des biens montre deux fois plus de biens par écran"
status: done
phase: P1
family: front
estimate: L
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3850]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#3-property"
tags: [front, design, fidelite, assemblee]
---

## Objectif utilisateur

Une agence parcourt son portefeuille sans défiler sans cesse : deux fois plus de biens par écran, chaque ligne restant lisible.

## Origine

Maquette « Assemblée » validée par le porteur le 2026-12-26. Plan : [`2026-12-26-trois-ecrans-assembles.md`](../../../plans/2026-12-26-trois-ecrans-assembles.md).

## Contrat de données

Aucun endpoint touché, aucun champ neuf : les filtres, le tri et les comptes restent ceux d'aujourd'hui.

## Direction UX

Maquette `nd-biens`, approche `e`, états `vide`, `selection`, `bilan`, `filtres`, `long`.

- Rangées d'une ligne à la souris ; au doigt, dont une tablette en largeur de bureau, des rangées plus hautes avec des cibles de 44 px.
- Les tuiles d'occupation deviennent une bande qui filtre ; la rangée entière ouvre la fiche.
- Les filtres se déplient au-dessus du tableau, fermés par défaut ; la barre de sélection prend la place de la barre d'outils.

## Critères d'acceptation

- [x] AC1 — À 1280 × 900 en Gestion, au moins 17 biens entiers au premier écran pour l'administration d'agence.
- [x] AC2 — La rangée entière ouvre la fiche, par un vrai lien ; la case, « ⋯ » et les boutons gardent leur propre geste, clavier compris.
- [x] AC3 — Avec un pointeur grossier, chaque cible fait 44 px.
- [x] AC4 — Un texte coupé se lit en entier au survol et au focus.
- [x] AC5 — Vue du bailleur, portefeuille vide, chargement, erreur et feuille de filtres du téléphone gardent leur contenu, dans la nouvelle
  composition.
- [x] AC6 — Filtre d'occupation, sélection, tri et mode survivent à l'adresse et au retour comme aujourd'hui.

## Critères communs

- [x] Chaque ligne de l'inventaire de la maquette est cochée, ou l'écart est écrit dans ce ticket avec sa raison.
- [x] Les tests existants de l'écran restent verts ; un test qui décrit l'ancienne composition est adapté, jamais affaibli.
- [x] À 360, 390, 768, 1024, 1280 et 1440 : ni débordement horizontal, ni contrôle recouvert, cibles de 44 px au téléphone.
- [x] Contraste, focus visible, ordre de lecture et noms accessibles tenus ; textes en `fr` et `en`, texte français en `wo`.
- [x] Captures avant et après prises et comparées ; planche remise au porteur, chiffres dans la PR.

## Livré

Mesuré le 2026-12-26 dans Chrome contre une API simulée (84 biens), à 1280 × 900 :

| | Avant | Après |
|---|---|---|
| Gestion, biens entiers (administration) | 8 | 18 |
| Annonces, cartes entières | 3 | 6 |
| Rangée du tableau, souris | 58,6 px | 36,9 px |
| Rangée du tableau, pointeur grossier | 58,6 px | 48 px |

L'inventaire de la maquette est couvert ligne à ligne, lignes « ✗ non dessiné » comprises : titre et bouton du bailleur,
avertissement du numéro sous le titre, portefeuille vide, squelette recalé sur la rangée, feuille de filtres du téléphone inchangée.

### Écarts à la maquette, et leur raison

- **Le panneau de filtres reste ouvert pendant une sélection** : le fermer ferait bouger le tableau sous le pointeur.
- **Deux puces neuves, « Mes biens » et « Archivés »** : panneau replié, rien d'autre ne nommait ces deux filtres.
- **De 1024 à 1279 px, Type, Visibilité et Agent des Annonces passent dans le panneau** : la barre n'a pas leur place.
- **« Changer l'agent responsable » n'apparaît sous 1280 px qu'une fois l'agent choisi**, comme au téléphone.
- **Le bilan d'un lot s'écrit sous la barre et descend le tableau de sa hauteur** (45 px pour un refus), comme dans la maquette : les refus se
  lisent en entier. L'apparition de la barre elle-même ne déplace rien.
- **Propriétaire et agent d'une carte d'annonce gardent leur ligne commune**, qui passe à la ligne sans couper de nom.
- **De 1024 à 1279 px, le tableau défile de côté dans sa carte**, comme dans la maquette (« Discutable », point 3).
- **Au doigt, un texte coupé se lit dans la fiche** : une infobulle ne s'ouvre pas au toucher.
