---
id: TCK-3922
title: "Après un geste, la même fiche n'est plus relue deux fois"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-336--le-succès-dun-geste-dit-seulement-après-la-relecture-des-listes"
tags: [front, pistes]
---

## Objectif utilisateur

Moins de lectures après chaque geste, sans rien changer à ce qui est relu.

## Contexte

Réf : **P336.07** du fichier de pistes. Une clé périme tout ce qu'elle commence. Vingt-quatre listes nommaient la famille ET l'une de ses fiches : la fiche partait deux fois.

## Contraintes strictes (métier)

- Aucune lecture relue avant ne cesse de l'être : la clé retirée est couverte par une autre de la même liste.

## Delta à produire

- [x] Clé couverte retirée : interventions, états des lieux, versions de documents, rôles d'agence, et l'annulation d'un passage d'étape (`['agent-crm']` couvre la fiche du client que la table nomme).
- [x] Garde `src/test/__tests__/listes-a-relire-sans-doublon.test.tsx` : chaque crochet de `src/lib/queries` est monté et sa liste évaluée ; une clé dont une autre est le début est refusée.

## Critères d'acceptation

- [x] AC1 — La garde nommait 25 clés dans 24 listes avant le retrait, aucune après.
- [x] AC2 — La garde refuse un doublon exact et ne confond pas la fiche 1 et la fiche 12.

## Hors périmètre

- Les listes écrites dans un composant, et celles de `invalidateQueries` appelé à la main.

## Notes d'implémentation

- L'état d'avant le retrait tient lieu d'ablation.
- La liste de la galerie d'intervention était la vingt-quatrième du mesureur : TCK-3920 l'avait déjà ôtée. `useAnnulerLePassageDEtape` lui avait échappé, sa seconde clé venant de `clesPerimees`.
- Les modules se chargent avec le fichier de garde : chargés dans le test, ils dépassaient les 20 s du délai sous charge.
