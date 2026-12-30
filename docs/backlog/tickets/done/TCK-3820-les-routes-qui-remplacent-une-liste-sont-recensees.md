---
id: TCK-3820
title: "Les routes qui remplacent une liste sont recensées"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#3-property"
  adr:
    - "docs/adr/0153-une-ecriture-sur-une-lecture-perimee.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-330--écritures-dapi-qui-remplacent-une-liste-entière-sans-juger-la-version-lue"
tags: [back, tests, architecture, concurrence, pistes]
---

## Objectif utilisateur

Une route neuve qui remplace une liste entière ne passe plus sans qu'on ait écrit pourquoi, ou prouvé qu'elle ne perd rien à deux.

## Contexte

Réf : **P330.08** du fichier de pistes. L'ADR-0153 pose la règle : une liste s'écrit par différence, et une route qui remplace une liste est une exception à nommer. Rien ne le vérifiait.

## Décision du porteur (déléguée)

> ADR-0153, écrit par la session : une liste s'écrit par ajouts et retraits, sans refus ; un texte long porte la version lue et se refuse en 409 ; un champ simple garde « le dernier enregistré gagne », avec la ligne de P303.09 ; reste à livrer : une garde qui recense les routes qui remplacent une liste, chacune avec un test à deux lecteurs ou une exception nommée avec sa raison ; les listes qui touchent à l'argent, aux droits ou à des données personnelles attendent leur propre décision ; aucune route ne change de forme par cette seule entrée

## Contrat de données

Aucun : aucune route ne change de forme.

## Contraintes strictes (métier)

- Les routes viennent du routeur et des requêtes, jamais d'une liste écrite de mémoire.
- Une ligne qui ne correspond plus à rien rougit aussi.

## Delta à produire

- [x] `tests/Feature/Architecture/ListesRemplaceesRecenseesTest.php` : trois tables, 49 routes.

## Critères d'acceptation

- [x] AC1 — Une route, ou une liste, qui n'est rangée nulle part fait rougir la CI.
- [x] AC2 — Un test à deux lecteurs cité et disparu fait rougir.
- [x] AC3 — Une ligne périmée fait rougir.

## Hors périmètre

- Les listes qui touchent à l'argent, aux droits ou à des données personnelles : elles attendent leur propre décision (P330.01, P330.03, P330.07, et la recherche d'un client).
- Changer la forme d'une route.

## Notes d'implémentation

- Deux routes ont un test à deux lecteurs : les équipements d'un bien et l'ordre de ses photos. Les autres qui remplacent une liste sont des exceptions nommées.
- Sept exceptions portent « non mesuré à deux » : leur raison vient de la lecture du code, pas d'un essai. Ce sont les premières à reprendre.
- La garde a trouvé une route absente de l'angle 330 : `PUT|PATCH /api/customers/{customer}` et les villes, quartiers et types recherchés. Ils sont déclarés dans un trait, que le recensement lit.
- Elle ne voit pas une liste reçue sans `FormRequest`, ni si une raison écrite est juste.
- C'est un test PHP et non un script `check-*.mjs` : brancher un script demande de modifier la CI, fermée à cet agent.
- Ablations : liste neuve sur une route rangée, test cité renommé, ligne périmée : 1 rouge chacune.
