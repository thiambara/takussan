---
id: TCK-3370
title: "Une relecture en panne garde le formulaire en cours : signalement, dépôt, fiche publique, avis"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
    - "docs/features.md#110-documents--contrats"
    - "docs/features.md#111-avis--réputation"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-284--écran-démonté-par-la-lecture-dont-il-dépend"
tags: [front, resilience, saisie, pistes]
---

## Objectif utilisateur

La personne qui remplit un formulaire sur une connexion faible garde ce qu'elle a tapé, coché ou joint quand la lecture
dont l'écran dépend se refait et échoue.

## Contexte

Réfs : **P284.03**, **P284.05**, **P284.07** et **P284.08** du fichier de pistes, même cause et même correctif. TCK-3160 a
écrit la règle pour les fiches ; ces écrans remplaçaient encore leur formulaire sur `isError` seul.

## Contrat de données

Aucun changement d'API.

## Contraintes strictes (métier)

- Une panne garde la dernière réponse ; un refus (403) ou une absence (404) la remplace (TCK-3160).

## Delta à produire

- [x] P284.03 — signalement du locataire, demande du personnel, contestation dans « Mes demandes ».
- [x] P284.05 — dépôt dans les documents de l'agence, ajout au coffre personnel.
- [x] P284.07 — fiche publique de l'agent, préférences de recherche du client.
- [x] P284.08 — avis sur une visite (« Mes visites »), avis à laisser ; « Réessayer » sur ce dernier.

## Critères d'acceptation

- [x] AC1 — Sur ces neuf écrans, une relecture en 503 garde la saisie, fichiers joints compris.
- [x] AC2 — Une relecture en 403 remplace l'écran par l'erreur.
- [x] AC3 — « Avis à laisser » en panne au premier chargement propose « Réessayer ».

## Hors périmètre

- « Avis reçus » et « Avis publiés » ont la même branche, et l'avis reçu porte une réponse en cours d'écriture.
- « Mes visites », page suivante des visites passées en panne : la page n'a jamais rien rendu, l'écran d'erreur la remplace.

## Notes d'implémentation

- Ablation : correctif retiré, les 10 tests neufs rougissent, chacun à la vérification qui suit le 503.
- Les tests vont dans `relecture-en-panne.test.tsx`, la classe de la règle, pas dans une classe par écran.
