---
id: TCK-3322
title: "Sous impersonation, les exports de rapport sont refusés comme les autres"
status: done
phase: P1
family: bug
estimate: XS
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-276--gardes-tenues-par-une-liste-de-chemins-écrite-à-la-main"
tags: [back, impersonation, exports, pistes]
---

## Objectif utilisateur

Que l'opérateur en session ne reparte pas avec les loyers, commissions et reversements d'un bailleur, ni la balance âgée d'une agence.

## Contexte

Réf : **P276.08** du fichier de pistes. [ADR-0055](../../../adr/0055-impersonation-en-lecture-seule-sans-jeton-dans-la-page.md) § 3 refusait les « exports de rapports » sans les nommer ; l'amendement du 2026-12-23 les nomme.

## Décision du porteur

« sous impersonation, le relevé d'un bailleur en CSV et la balance âgée de l'agence en PDF sont des exports de rapport et entrent dans `REFUSED_READS` (403 `impersonation.read_only`) ; le relevé d'un bailleur en PDF reste lisible, comme chaque document du coffre ; tests : une assertion par route, sous session et sous son propre jeton ; spec : ADR-0055 § 3, amendée par la session »

## Delta à produire

- [x] `EnforceImpersonationReadOnly::REFUSED_READS` : `api/owner-statements/csv` et `api/agencies/*/finance/aging.pdf`.

## Critères d'acceptation

- [x] AC1 — Sous session : 403 `impersonation.read_only` sur chacune des deux routes ; 200 sous le jeton de la personne.
- [x] AC2 — Le relevé en PDF, le relevé à l'écran et la balance âgée à l'écran restent lisibles sous session.

## Hors périmètre



## Notes d'implémentation

- Ablation : la ligne de la balance âgée retirée, puis le relevé fermé en entier (`owner-statements/*`) → rouge à chaque fois.
