---
id: TCK-3850
title: "La fiche d'un bien montre le prix, le coût d'entrée et la visite sans défiler"
status: review
phase: P1
family: front
estimate: L
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#12-recherche--découverte-publique"
  models:
    - "docs/models-spec.md#3-property"
tags: [front, design, fidelite, assemblee]
---

## Objectif utilisateur

Un visiteur qui ouvre une annonce voit tout de suite combien elle coûte, ce qu'il paie à l'entrée et comment la visiter.

## Origine

Maquette « Assemblée » validée par le porteur le 2026-12-26. Plan : [`2026-12-26-trois-ecrans-assembles.md`](../../../plans/2026-12-26-trois-ecrans-assembles.md).

## Contrat de données

Aucun endpoint touché. Le coût d'entrée s'affiche tel que l'API le sert ; sa règle de calcul change à part (piste P333.01).

## Direction UX

Maquette `nd-fiche`, approche `e`, états `vente`, `loue`, `longue`, `limite`.

- **Ordinateur** : une grande photo et une bande de photos à gauche, la carte de décision à droite dès le premier écran.
- **Téléphone** : contrat et compteur sur la photo, « Comparer » à côté du favori, caractéristiques en une ligne sous le titre, lignes du
  coût d'entrée toujours visibles, vues et référence au pied des caractéristiques.

## Critères d'acceptation

- [x] AC1 — À 1280 × 900, prix, total à l'entrée et « Demander une visite » sont entiers au premier écran, location comme vente.
- [x] AC2 — À 390 × 844, prix, titre, coût d'entrée et barre d'action sont entiers au premier écran.
- [x] AC3 — La galerie rend 0, 1, 2, 3, 4, 5 photos et plus sans trou ni photo étirée ; « Voir toutes les photos » garde son compte.
- [x] AC4 — L'étage se lit « 3 / 5 » quand l'étage et le nombre d'étages sont connus, et la note suit le format de la langue (« 4,6 »).
- [x] AC5 — Statuts, « En vedette », « Urgent », « Baisse de prix », « Neuf », « Sur plan », séjour court, propre annonce et plusieurs numéros
  gardent leur comportement.
- [x] AC6 — La photo principale reste l'image prioritaire ; aucun décalage de mise en page au chargement.

## Critères communs

- [x] Chaque ligne de l'inventaire de la maquette est cochée, ou l'écart est écrit dans ce ticket avec sa raison.
- [x] Les tests existants de l'écran restent verts ; un test qui décrit l'ancienne composition est adapté, jamais affaibli.
- [x] À 360, 390, 768, 1024, 1280 et 1440 : ni débordement horizontal, ni contrôle recouvert, cibles de 44 px au téléphone.
- [x] Contraste, focus visible, ordre de lecture et noms accessibles tenus ; textes en `fr` et `en`, texte français en `wo`.
- [ ] Captures avant et après jointes à la PR.

## Mesures

Relevées dans Chrome sur `next dev`, l'API remplacée par des réponses simulées, haut et bas en pixels.

| Écran | Prix | Total à l'entrée | Bouton de visite |
|---|---|---|---|
| 1280 × 900, location, avant | 717-749 | 896-914 | 939-978 |
| 1280 × 900, location, après | 232-264 | 411-432 | 458-497 |
| 1280 × 900, vente, avant | 787-819 | sans objet | 900-940 |
| 1280 × 900, vente, après | 232-264 | sans objet | 345-385 |
| 390 × 844, location, avant | 309-339 | 552-580 | 784-832 (barre) |
| 390 × 844, location, après | 309-339 | 453-481 | 784-832 (barre) |
| 768 × 1000, location, avant | 108-138 | 646-674 | 940-988 (barre) |
| 768 × 1000, location, après | 108-138 | 610-638 | 940-988 (barre) |
| 768 × 1000, vente, avant | 108-136 | sans objet | 777-821 |
| 768 × 1000, vente, après | 108-136 | sans objet | 737-781 |

Titre de 252 caractères : la visite finit à 654 à 1280, le total à 656 à 390. Décalage de mise en page nul et aucun débordement
horizontal sur toutes les captures ; la plus grande peinture est la photo principale dès qu'il y a une photo.

## Écarts à la maquette

- **2 et 3 photos** : les autres photos se rangent à droite de la grande, dans le même cadre. La règle de l'inventaire (la bande partage sa
  largeur) aurait étiré une seule photo sur toute la largeur et 96 px de haut.
- **« Voir toutes les photos »** reste sur la grande photo : sur la petite, il en cachait la moitié. Absent quand il n'y a qu'une photo.
- **De 768 à 1023, non dessiné** : une colonne, et l'ancienne mosaïque (grande photo à gauche, quatre petites au plus à droite, cadre
  160:63), pour que le total et la visite restent au premier écran. Mêmes boutons que la bande, replacés par la grille : la cinquième vignette
  y est masquée, « Voir toutes les photos » garde le compte entier.
- **Tailles de texte** : celles des jetons du site (ADR-0107), un peu plus petites à l'ordinateur que celles de la maquette.
- **Étage** : si seul le nombre d'étages est connu, le libellé est « Étages » ; le rez-de-chaussée (0) se lit « 0 / 5 ».
- **En-tête du site** : inchangé, la maquette en dessinait un plus simple.

## Inventaire

Lignes relues une à une, toutes tenues sauf les écarts ci-dessus. Vues à l'écran : location, vente, séjour court, bien loué, titres long et
limite, 0 à 5 photos et 8, photos verticales, tous les badges, contact sans téléphone, `en`.
Vues aussi à 390 et 1280 : propre annonce (« Envoyer un message » disparaît, WhatsApp et Appeler restent, comme avant), trois numéros
révélés par « Appeler », historique du prix, dépôt d'un avis puis « déjà laissé ». Relues dans le code seulement : réponse à un avis, biens
récemment consultés, fenêtres. 360 et 1440 n'ont été vus que pour la location.

## Clavier, à 1280

Parcours joué dans Chrome : fil d'Ariane, gestes, grande photo, « Voir toutes les photos », bande, carte de décision, contact, puis le reste.
Deux défauts trouvés et corrigés : la carte de décision ne prenait le focus qu'après le plan et les avis (elle suit maintenant les photos dans
le DOM), et l'anneau de focus des photos était recouvert par l'image (il se peint au-dessus). L'anneau de « Demander une visite », celui du
bouton partagé, a la couleur du bouton : il se voit comme un élargissement de 3 px. Non modifié ici, il sert tout le site.
