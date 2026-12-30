---
id: TCK-3781
title: "Les fiches de visite et de réservation ne lient plus une page publique introuvable"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-327--bien-vendu-archivé-ou-indisponible-avec-des-engagements-ouverts"
tags: [api, front, visits, bookings, pistes]
---

## Objectif utilisateur

Le client ne tombe plus sur une page introuvable depuis sa visite ou sa demande.

## Contexte

Réf : **P327.07** du fichier de pistes. Les fiches liaient `/properties/{slug}` dès que le bien avait un `slug`. Critère accordé : V7, mineur.

## Décision du porteur (déléguée)

> la fiche de la visite (les deux « Voir le bien » qui mènent à `/properties/{slug}`, téléphone et bureau) et la fiche de la réservation côté client ne lient plus la page publique d'un bien quand cette page rend 404 (bien archivé, privé, jamais annoncé) ; l'API le dit à la fiche par un booléen, jugé par `EtatPublicDuBien::pour()`, sans copier sa règle et sans requête de plus par ligne de liste ; `slug` reste servi, « Proposer un autre créneau » le lit ; un bien loué, vendu, indisponible ou en maintenance dont la page dit l'état garde son lien ; le lien du personnel vers `/app/properties/{id}` ne change pas ; aucun texte neuf ; tests : bien archivé → aucun lien sur les deux fiches, titre et photo toujours là ; bien `sold` encore public → lien gardé ; bien `available` inchangé ; reste : dire l'état du bien sur les deux fiches, le sort du rappel de visite pour un bien vendu ou archivé, et montrer les visites à venir au moment du geste, à décider avec P327.04 et P327.06

## Reste à faire

- dire l'état du bien sur les deux fiches, le sort du rappel de visite pour un bien vendu ou archivé, et montrer les visites à venir au moment du geste, à décider avec P327.04 et P327.06

## Hypothèses (mode sans humain)

- Clé absente (liste, réponse d'une version antérieure) : le lien reste, comme avant.

## Delta attendu

- [x] API : `property_has_public_page` sur la fiche d'une visite et d'une réservation, jugé par `EtatPublicDuBien::pour()`.
- [x] Front : `CarteLieu`, la carte du bien au bureau et `BookingDetail` ne lient plus la page quand il est faux.

## Critères d'acceptation

- [x] Bien archivé → aucun lien sur les deux fiches, titre et photo toujours là.
- [x] Bien `sold` encore public → lien gardé.
- [x] Bien `available` → inchangé.
- [x] Aucune requête de plus par ligne de liste.

## Hors périmètre

- Le lien du personnel vers `/app/properties/{id}` ne change pas.

## Notes d'implémentation

- La carte du fil de messages n'a pas la clé : elle rend la même ressource, une fois par carte, sans lier la page.
- Trois requêtes de plus par fiche ouverte : la règle publique se relit, elle ne se recopie pas.
