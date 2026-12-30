---
id: TCK-3147
title: "Un écran sans barre d'onglets garde son en-tête et son « ✕ » au défilement"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
    - "docs/features.md#19-état-des-lieux--inventaires"
  adr:
    - "docs/adr/0134-au-telephone-la-page-de-app-defile-et-ses-barres-s-effacent.md"
    - "docs/adr/0136-chaque-page-de-app-a-un-profil-d-espace.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-259--espace-au-téléphone-de-app"
tags: [front, mobile, coque, pistes, adr-0134]
---

## Objectif utilisateur

Sur un écran plein du téléphone, on peut toujours sortir : l'en-tête et son « ✕ » ne disparaissent pas au défilement.

## Contexte

Réf : **P259.06** du fichier de pistes.

L'effacement s'active sur toute page en mode document ; la pastille qui rappelle les barres n'est rendue qu'avec la
barre d'onglets. Un écran plein sans barre d'action efface donc son en-tête sans rien pour le rappeler.

## Décision du porteur (déléguée)

> ne plus effacer l'en-tête quand l'écran n'a pas de barre d'onglets : l'effacement s'active à la même condition que la pastille (mode document ET barre d'onglets rendue), donc l'en-tête et son « ✕ » restent sur `/app/inventories/new`, `/app/maintenance/new` et « Et maintenant ? » ; pas de pastille sur ces écrans ; les pages qui portent la barre d'onglets ne changent pas

## Contraintes strictes (métier)

- L'effacement et la pastille lisent une seule et même condition.

## Delta à produire

- [x] `AppShell` : une condition commune à l'effacement et à la pastille.
- [x] Tests : les deux routes, l'écran plein déclaré par une page, et une page à barre d'onglets.

## Critères d'acceptation

- [x] AC1 — `/app/inventories/new` et `/app/maintenance/new`, défilées de 300 px : en-tête en place, aucune pastille.
- [x] AC2 — Un écran plein déclaré par la page (« Et maintenant ? ») : de même.
- [x] AC3 — `/app/leases` : les barres s'effacent et la pastille les rappelle, comme avant.

## Hors périmètre

- Les seuils et les délais de l'effacement.

## Notes d'implémentation

- « Et maintenant ? » est éprouvé par ce qu'il déclare (`forme="plein-ecran"`), pas par son écran monté.
- Une sélection ou un formulaire à enregistrer désactive désormais l'effacement au lieu de le retenir : leur barre
  d'action le bloquait déjà.
- Sans la condition commune, les trois tests d'écran plein rougissent ; celui de `/app/leases` reste vert.
