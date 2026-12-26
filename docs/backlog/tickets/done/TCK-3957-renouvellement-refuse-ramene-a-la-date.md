---
id: TCK-3957
title: "Le renouvellement refusé pour une échéance déjà réglée ramène à la date et nomme les échéances"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-339--refus-que-lapi-connaît-déjà-avant-létape-coûteuse"
tags: [front, baux, paiements, pistes]
---

## Objectif utilisateur

L'agence dont le renouvellement est refusé lit quelles échéances bloquent, et se retrouve devant la date à corriger, sans rien avoir à ressaisir.

## Contexte

Réf : **P339.05** du fichier de pistes. Mesuré par le mesureur : bail sans fin, échéance du 5 décembre déjà payée, début proposé aujourd'hui → 409 `lease.renewal_overlaps_paid_schedule`, avec `payments`. L'écran n'affichait que la phrase, sur le récapitulatif, sans le champ à corriger.

## Décision du porteur (déléguée)

au refus `lease.renewal_overlaps_paid_schedule`, le dialogue de renouvellement revient au premier écran, celui de la date, garde toute la saisie, affiche le message de l'API et, dessous, les échéances de `payments`, chacune par sa référence et sa date d'échéance au format du site ; les autres refus restent où ils sont ; la date proposée par défaut ne change pas ; front seul, aucune règle de l'API ne change ; tests : ce refus → premier écran, message et échéances affichés, loyer et conditions saisis gardés ; `payments` absent ou vide → le message seul ; un autre refus → le récapitulatif reste ; textes en `fr` et `en`, texte français en `wo` ; reste : la première date possible, calculée par l'API et proposée à l'écran

## Reste à faire

la première date possible, calculée par l'API et proposée à l'écran

## Contraintes strictes

- Front seul : aucune règle de l'API ne change.
- La date proposée par défaut ne change pas.
- Les autres refus restent sur le récapitulatif.

## Delta à produire

- [x] `LeaseRenewalDialog` : à ce code, retour au premier écran, saisie gardée, message puis échéances de `payments` (référence et date au format du site).
- [x] `lease.renewal.echeance_en_cause` en `fr`, `en`, et texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — ce refus → premier écran, message et échéances affichés ; début, loyer et conditions saisis gardés.
- [x] AC2 — `payments` absent, vide ou illisible → le message seul, au premier écran.
- [x] AC3 — un autre refus → le récapitulatif reste, sans liste.

## Notes d'implémentation

- `ErrorState` met son message dans un `<p>`, où une liste n'est pas permise : le bandeau est ici un `DestructiveBanner`, au même rendu.
- Changer la date de début efface le refus : il portait sur l'ancienne.
- Ablation : le retour au premier écran retiré, quatre tests rougissent.
- Non vérifié au navigateur.
