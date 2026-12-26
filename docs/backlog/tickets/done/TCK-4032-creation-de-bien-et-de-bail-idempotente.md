---
id: TCK-4032
title: "Réessayer la création d'un bien ou d'un bail après une réponse perdue n'en crée pas un second"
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
    - "docs/features.md#11-gestion-des-biens"
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#3-property"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-350--gestes-faits-de-plusieurs-requêtes-coupés-au-milieu"
tags: [api, front, annonces, baux, idempotence, pistes]
---

## Objectif utilisateur

Après une coupure, le second « Publier » ou « Créer » retrouve l'objet déjà créé.

## Contexte

Réf : **P350.07** du fichier de pistes. Comportement attendu écrit par l'ADR-0072 ; les deux routes ne portaient pas l'intergiciel, et le front n'envoyait pas la clé.

## Contraintes strictes (métier)

- L'en-tête reste facultatif (ADR-0072 § 1).
- La clé naît dans le composant, jamais dans l'action serveur (§ 7).

## Delta à produire

- [x] Intergiciel `idempotent` sur `properties.store` et `leases.store`, inscrites à `IdempotentRoutesTest`.
- [x] `createPropertyAction` et `createProperty` transmettent la clé que tient l'assistant (`useCleIdempotence`).
- [x] `useCreateLease` : `idempotence: true`.

## Critères d'acceptation

- [x] AC1 — Même corps, même clé, à 30 s : un bien, un bail, la première réponse rejouée, le bailleur prévenu une fois.
- [x] AC2 — Création coupée puis rejouée : la même clé repart ; `idempotency.key_reused` : la suivante est neuve.
- [x] AC3 — Un autre bail part sous une clé neuve.

## Hors périmètre

- La reprise du brouillon après fermeture de la page : la clé vit avec le composant (P350.01, au porteur).

## Notes d'implémentation

- Ablation : clé non passée, clé non renouvelée, option du bail retirée, en-tête non transmis → un rouge chacun ; les deux scènes de l'API étaient rouges avant l'intergiciel.
