---
id: TCK-3562
title: "Le lien de paiement dit qu'un paiement en ligne est déjà ouvert, et jusqu'à quand"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#84-leasepaymentlink-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-302--réponses-fabriquées-dans-les-tests-du-front-que-lapi-ne-rend-jamais"
tags: [front, paiements, lien-public, pistes]
---

## Objectif utilisateur

Un locataire sans compte qui change de moyen de paiement sait pourquoi le second est refusé, et quand il s'ouvrira.

## Contexte

Réf : **P302.05** du fichier de pistes, `validé (délégué)`. Critère accordé : V7. Un paiement ouvert depuis moins de 30 minutes en refuse un autre (409 `payment.checkout_in_progress`). `/app` lit ce refus (TCK-593, N2) ; la page publique disait « Réessayez dans un instant ».

## Décision du porteur (déléguée)

> la page publique lit le 409 `payment.checkout_in_progress` par `checkoutEnCours`, et dit la phrase de `/app` à la place de « Réessayez dans un instant » : « Un paiement en ligne de {amount} est déjà en cours sur cette échéance. Terminez-le, ou réessayez après {time}. » (`en` : la phrase anglaise existante ; `wo` : le texte français si la clé est neuve) ; les boutons des fournisseurs restent tous là, celui du paiement ouvert le reprend déjà ; un 409 sans montant et toute autre erreur gardent le message d'aujourd'hui ; même chose pour le lien de la pénalité seule, qui partage ces boutons ; la règle des 30 minutes et l'API ne changent pas ; tests : 409 mesuré → montant et heure affichés, boutons actifs ; 409 sans montant → message général ; autre erreur → message général ; reste : nommer le fournisseur du paiement ouvert et proposer explicitement de le reprendre

## Reste à faire

> nommer le fournisseur du paiement ouvert et proposer explicitement de le reprendre

## Delta à produire

- [x] `PayLinkReception` lit le 409 par `checkoutEnCours`.
- [x] `lienPublic.paiement.checkoutEnCours` : la phrase de `/app` en `fr` et `en`, le texte français en `wo`.
- [x] Tests : `PayLinkReception.test.tsx`.

## Critères d'acceptation

- [x] AC1 — 409 mesuré : le montant ouvert et l'heure, boutons actifs, sur l'échéance comme sur la pénalité seule.
- [x] AC2 — 409 sans montant ou sans heure, autre refus, panne : le message général.

## Hors périmètre

- La règle des 30 minutes et l'API.

## Notes d'implémentation

- Sans `retry_after`, la phrase n'aurait pas d'heure à dire : le message général vaut aussi dans ce cas.
- La phrase est recopiée dans `lienPublic` : la page publique ne reçoit pas l'espace `payments` (`namespaces.json`).
- Ablation : le composant d'origine sous les tests neufs, les deux tests du 409 mesuré rougissent.
