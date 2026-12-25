---
id: TCK-3578
title: "Modifier les termes d'un bail en brouillon depuis sa fiche, qui dit la pénalité de retard"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-304--réglages-dagence-que-seul-lécran-applique-à-la-création"
tags: [front, api, lease, pistes]
---

## Objectif utilisateur

Qui prépare un bail corrige la pénalité, les charges ou le préavis d'un brouillon sans l'abandonner, et lit sur la fiche la pénalité que le contrat imprimera.

## Contexte

Réf : **P304.03** du fichier de pistes. Le `PATCH` d'un bail accepte ces termes avant la signature (ADR-0110 § 10), mais aucun écran ne l'appelait, et la fiche taisait la pénalité.

## Décision du porteur (déléguée)

> « Modifier les termes » sur la fiche d'un bail en brouillon, pour qui peut déjà modifier ce bail, limité aux termes que le `PATCH` admet aujourd'hui (pénalité, délai de grâce, charges, préavis et les autres clés de `UpdateLeaseRequest`) ; la fiche montre aussi une ligne « Pénalité de retard », « Aucune » comprise ; après l'envoi en signature, le geste disparaît ; ni la caution, ni le jour de paiement, ni la date de fin ne deviennent modifiables ici : ils attendent la décision 184 du porteur ; tests : brouillon sans pénalité → la fiche le dit et offre de la changer ; envoi en signature → geste absent ; lecteur sans droit de modifier → geste absent ; seules les clés modifiées partent

## Hypothèses (mode sans humain)

- « Les termes » sont les clés d'`UpdateLeaseRequest` que le contrat imprime (`Lease::CONTRACT_PRINTED_TERMS`) : charges, pénalité, délai de grâce, préavis, indemnité de départ, plafond de révision.
- Une vente n'a aucun de ces termes (le formulaire de création les lui retire) : le geste et la ligne de pénalité y sont absents.
- Vider un champ rempli se refuse : `null` rendrait la main au réglage de l'agence ou au défaut de 30 jours. « Aucune » s'écrit 0.

## Delta à produire

- [x] `abilities.edit_terms` (`GestesDuBail`) : brouillon de location, règle de `update`.
- [x] « Modifier les termes » dans les gestes de la fiche ; seules les clés changées partent.
- [x] La ligne « Pénalité de retard » de la carte Loyer, « Aucune » comprise.
- [x] Tests : `LeaseAbilitiesTest`, `FeuilleDesTermes.test.tsx`, et les tests existants des gestes, des cartes et de la fiche.

## Critères d'acceptation

- [x] AC1 — Brouillon sans pénalité : la fiche le dit et offre de la changer.
- [x] AC2 — Après l'envoi en signature, le geste est absent.
- [x] AC3 — Lecteur sans droit de modifier : geste absent.
- [x] AC4 — Seules les clés modifiées partent au `PATCH`.

## Hors périmètre

- La caution, le jour de paiement et la date de fin (décision 184 du porteur).
- Le `PATCH` d'un bail en attente de signature, que l'API accepte toujours en défigeant le contrat.

## Reste à faire

- `commission_amount` et `agent_id`, les deux autres clés d'`UpdateLeaseRequest` : le mandat de l'agence, absent du contrat et interdit au bailleur. La commission d'un bail à l'écran attend le porteur (P304.04).

## Notes d'implémentation

- L'état est jugé par l'API (ADR-0139), d'où une clé d'`abilities` plutôt qu'un test du statut à l'écran.
- La fiche reçoit l'indemnité et le plafond **résolus** (réglage de l'agence compris). Envoyer tout le formulaire les aurait figés sur le bail : c'est la raison de l'envoi des seules clés changées.
- Ablations, une à une, toutes rouges : le brouillon, la vente et le droit dans `peutModifierLesTermes()` ; le filtre des clés changées ; le refus d'un champ vidé ; `edit_terms` remplacé par le statut ; la ligne « Aucune ».
- L'écran n'a pas été ouvert dans un navigateur : rendu vérifié par les tests seulement.
- Textes `wo` : le français tel quel (wolof en pause).
