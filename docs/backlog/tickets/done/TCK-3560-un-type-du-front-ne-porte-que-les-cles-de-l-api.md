---
id: TCK-3560
title: "Un type du front ne porte que des clés que l'API émet, et un test le garde"
status: done
phase: P2
family: technique
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#5-booking"
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-302--réponses-fabriquées-dans-les-tests-du-front-que-lapi-ne-rend-jamais"
tags: [front, tests, contrat, pistes]
---

## Objectif utilisateur

Celui qui lit une fiche n'y trouve plus un blanc ou une date fausse parce qu'un écran attend une clé qui n'existe pas.

## Contexte

Réf : **P302.07** du fichier de pistes, `retenu · autonome` (A5, et A3 pour les clés que rien ne remplit). P100.02 (TCK-1180) avait retiré cinq clés de `Booking` et figé celles de la ressource, côté API seulement : P302.03 et P302.04 sont le même défaut, sur d'autres clés.

## Reste à faire

> étendre la garde aux autres types du front, ressource par ressource

## Delta à produire

- [x] Retirées des types, avec leurs replis et leurs valeurs de test : huit clés de `Booking`, deux de `BookingPayment` (deux autres par TCK-3558), trois de `Lease`, `birth_date` et `full_name` d'un client.
- [x] `terms` et `special_conditions` deviennent optionnels sur `Lease` : le détail seul les rend.
- [x] Garde : `src/types/__tests__/contrat-de-l-api.test.ts` compare `Booking`, `BookingPayment`, `Lease` et `CustomerDetail` à leur `Resource` PHP.

## Critères d'acceptation

- [x] AC1 — Une clé d'un de ces quatre types que sa ressource n'émet pas fait rougir le test, qui la nomme.
- [x] AC2 — Une clé ajoutée hors de `toArray` a son exception, avec l'écriture PHP qui la produit et sa raison ; une exception inutile, ou que le PHP n'écrit plus, rougit.
- [x] AC3 — Aucun écran ne change : les replis retirés ne servaient jamais.

## Hors périmètre

- Les autres types, à ajouter ressource par ressource.
- Les réponses que les tests font rendre à `lib/queries` sans passer par la doublure.

## Notes d'implémentation

- `full_name` manquait au relevé du mesureur : `CustomerResource` ne l'émet que dans `added_by`, et une recherche du nom seul le croit présent. La garde ne lit donc que le premier niveau du tableau, et une exception cite l'écriture PHP exacte, pas un nom.
- Ablation : `payment_date` remis dans le type rougit ; `special_conditions` retiré de `LeaseResource` rougit.
