---
id: TCK-3610
title: "Une seule vente signée par bien, « Vendu » proposé à sa signature, et aucune indemnité à son annulation"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3479, TCK-3536, TCK-3542]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  adr:
    - "docs/adr/0148-un-bien-n-a-qu-un-bail-en-cours-une-chambre-est-un-bien.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-300--un-bien-loué-par-un-bail-en-vigueur-reste--disponible--et-en-ligne"
tags: [api, front, lease, sale, pistes]
---

## Objectif utilisateur

Un bien ne se vend pas deux fois, et l'agence n'oublie pas de le dire vendu.

## Contexte

Réf : **P300.09** du fichier de pistes. `BauxEnCours::refuserUnSecond()` laissait passer toute vente. L'ADR-0148 est amendé du 2026-12-25. Critère accordé : V7.

## Décision du porteur

> à l'activation d'une vente, l'écran propose de passer le bien en « Vendu », sans rien changer seul, et montre les offres et visites encore ouvertes ; l'activation d'une seconde vente du même bien est refusée (409, code propre, sous le verrou du bien) tant qu'une autre est `active`, avec un avertissement dès la création ; annuler une vente n'entraîne aucune indemnité automatique ; rien ne change entre vente et location ; tests : seconde vente → 409, première annulée → acceptée et aucune indemnité ; texte français en `wo` ; spec : ADR-0148, écrite ou amendée par la session

## Hypothèses (mode sans humain)

- « Active » est le seul statut `active` : une vente en cours de rupture (`terminating`) ne bloque plus la suivante.
- Les dates ne comptent pas entre deux ventes, à la différence des baux.
- « Vendu » se propose aussi pour un bien hors ligne : le statut ferme les offres déjà reçues. Rien n'est proposé si le bien est déjà « Vendu » ou archivé, ou sans le droit de le modifier.
- « Aucune indemnité » vaut pour les deux voies, « Résilier » et la rupture avec préavis ; la fiche et le contrat disent donc 0 mois pour une vente.
- Le wolof porte le texte français (langue en pause).

## Delta attendu

- [x] `BauxEnCours::ventesActives()`, et le refus `lease.property_already_sold` (409).
- [x] `active_sales` de `GET /api/leases/defaults`, dit par le formulaire d'une vente.
- [x] `abilities.mark_property_sold` ; la fiche ouvre `PasserLeBienDialog` en « Vendu » à l'activation, puis garde le geste.
- [x] `EarlyTerminationService::penaltyMonthsFor()` rend 0 pour une vente.

## Critères d'acceptation

- [x] Seconde vente → 409, par papier et par code, sous le verrou du bien ; première annulée → acceptée, sans indemnité.
- [x] Vente et location sur le même bien : rien ne change.
- [x] À l'activation, « Vendu » se propose avec les offres et visites ouvertes, aucune cochée ; le statut ne bouge pas seul.

## Hors périmètre

- Les ventes déjà actives ensemble ne sont pas touchées.

## Notes d'implémentation

- Ablation API : refus, filtre `active`, indemnité, statut du bien, droit, retirés un par un → 2, 2, 2, 1 et 1 rouges ; front : geste « Vendu », avertissement, garde « vente seule » → 1 rouge chacun ; remis, verts.
