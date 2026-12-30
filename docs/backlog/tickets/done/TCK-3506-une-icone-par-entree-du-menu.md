---
id: TCK-3506
title: "Une icône distincte par entrée du menu de /app"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-2742]
blocks: []
spec_refs:
  features:
    - "docs/features.md#navigation-de-la-console-selon-le-profil-actif"
  models: []
  adr:
    - "docs/adr/0090-la-coque-de-app-sans-barre-du-haut.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-288--téléphone-couché-et-tablette"
tags: [front, navigation, icones, tablette, pistes]
---

## Objectif utilisateur

Sur une tablette, où le menu n'est qu'une colonne d'icônes, la personne reconnaît chaque page sans l'ouvrir.

## Contexte

Réf : **P288.06** du fichier de pistes. TCK-2742 avait suivi les maquettes, qui donnent la même icône à plusieurs entrées.
L'amendement d'ADR-0090 du 2026-12-24 écrit la règle (§ 7).

## Décision du porteur

> une icône distincte par entrée dans `catalogue.ts` et `pages-admin.ts`, « États des lieux » et « Entrées en attente » compris ; une icône des maquettes ne change que pour lever un doublon ; garde : deux entrées d'un même menu ne partagent pas une icône ; libellé court ou panneau : plus tard, sur maquette ; mesure au navigateur à 820 et 1440 px ; spec : ADR-0090 § 7, écrite ou amendée par la session

## Contrat de données

Aucun changement d'API.

## Direction UX / Artistique

Une icône des maquettes reste, sauf quand elle double celle d'une autre entrée du même menu.

## Contraintes strictes (métier)

- Le libellé, l'ordre et l'accès d'une entrée ne bougent pas.

## Delta à produire

- [x] Propriétaires (poignée de main), carnet des prestataires (carnet), crédits (pièces), recherches sauvegardées (liste à la loupe).
- [x] Équipe (personne et roue), abonnement (billet), finances (banque), modération des biens (marteau), journal d'audit (horloge).
- [x] Garde : aucun menu composé ne porte deux fois la même icône.

## Critères d'acceptation

- [x] AC1 — Pour chaque persona et chaque combinaison de rôles qui y mène, aucune icône n'est portée par deux entrées.
- [x] AC2 — Au navigateur, à 820 et 1440 px : aucun doublon pour l'administrateur, l'agent et le locataire.

## Reste à faire

Libellé court sous l'icône, ou panneau : plus tard, sur maquette.

## Hors périmètre

- Les icônes dans les pages, et la console `/super-admin`.

## Notes d'implémentation

- « Entrées en attente » n'est plus une entrée du menu depuis TCK-2644 : il n'y avait rien à séparer d'« États des lieux ».
- Trois entrées de publication gardent la même icône : leurs accès s'excluent, aucun menu n'en montre deux.
- L'administrateur d'agence garde le portefeuille des maquettes pour « Finances » : c'est une icône propre à son persona.
- Ablation : « Propriétaires » remis à l'icône de « Clients » fait rougir la garde. Avant correctif, les sept personas rougissaient.
- Le relevé au navigateur s'est fait sous `next dev`, avec une API factice et Chrome sans fenêtre, tous les groupes dépliés.
