---
id: TCK-3430
title: "Téléphone couché : le calendrier du séjour garde l'écran, son en-tête défile"
status: done
phase: P3
family: applicatif
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3424]
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  adr: []
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-288--téléphone-couché-et-tablette"
tags: [front, reservations, responsive, pistes]
---

## Objectif utilisateur

Sur un téléphone couché, un locataire voit plus de deux semaines du calendrier pour choisir ses dates.

## Contexte

Réf : **P288.10** du fichier de pistes. À 844 × 390, l'en-tête et la barre collés laissaient 189 px au calendrier.

## Décision du porteur (déléguée)

> sur l'écran des dates du tunnel de réservation, l'en-tête ne colle plus en haut quand l'écran fait 30 rem de haut ou moins (la règle de `WelcomeModal`) : il défile avec la page ; la barre basse, qui porte le total et « Continuer », reste collée ; au-dessus de ce seuil et dès `lg`, rien ne change ; test : la règle est bornée à la hauteur ; mesure au navigateur à 844 × 390 et 390 × 844 ; reste : l'aperçu de l'assistant de publication sur un écran bas ; le tiroir des filtres et la recherche publique ne changent pas

## Contraintes strictes

- La barre du total et « Continuer » reste collée en bas.

## Delta à produire

- [x] L'en-tête de l'écran des dates ne colle plus sous la variante `ecran-bas`.

## Critères d'acceptation

- [x] AC1 — À 844 × 390, page défilée, l'en-tête a quitté l'écran et la barre y est.
- [x] AC2 — À 390 × 844 et dès `lg`, rien ne change.

## Reste à faire

l'aperçu de l'assistant de publication sur un écran bas ; le tiroir des filtres et la recherche publique ne changent pas

## Hors périmètre

- Les autres écrans du tunnel.

## Notes d'implémentation

- Ablation : la classe retirée, 2 rouges ; la borne de hauteur remplacée par `md`, 1 rouge.
