---
id: TCK-3505
title: "La fiche du bailleur s'ouvre à l'agent qui tient owners.update"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-291--rôles-personnalisés-aux-capacités-dépareillées-face-à-léditeur-et-aux-écrans"
tags: [back, front, autorisation, bailleurs, pistes, adr-0031]
---

## Objectif utilisateur

L'agent à qui l'agence confie les réglages d'un bailleur ouvre la fiche où ils se règlent.

## Contexte

Réf : **P291.04** du fichier de pistes, `validé`. Critères accordés : V2 et V3. ADR-0031, amendement du 2026-12-24, point 5, déjà écrit par la session.

## Décision du porteur

> la fiche du bailleur s'ouvre, écran et API, à qui tient `owners.update` dans l'espace ouvert ; RIB en clair et départ du bailleur restent à l'administrateur ; tests : agent avec la capacité → fiche et réglage 200, RIB masqué, départ 403 ; agent sans → 403 et 403 ; `GesteEtFicheParityTest` gagne un acteur qui tient une capacité de plus que son rôle système ; spec : ADR-0031, écrite ou amendée par la session

## Contrat de données

- `GET /api/owners/{id}` : 200 pour l'agent qui tient `owners.update` dans l'agence du profil ; forme inchangée.
- `GET /api/properties/{id}` : `owner_profile_id` lui est rendu de même.

## Delta à produire

- [x] `OwnerProfilePolicy::viewDetail` accorde ce que `update` accorde ; `viewSensitive` et `depart` inchangées.
- [x] Front : `ouvreLaFicheDuBailleur(roles, capacites)`, lu par la garde de la page, le carnet et la fiche du bien ; RIB en clair et départ à l'administrateur seul.

## Critères d'acceptation

- [x] AC1 — Agent avec `owners.update` : fiche 200 au RIB masqué, réglage 200, RIB en clair 403, départ 403.
- [x] AC2 — Agent au rôle système : fiche 403, réglage 403, aucun lien, page introuvable.
- [x] AC3 — `GesteEtFicheParityTest` : un agent qui tient une capacité de plus que son rôle système n'agit sur aucune fiche qu'il ne lit pas.

## Hors périmètre

- Les montants de la fiche restent à qui tient `payouts.create` (`OwnerDirectory::readsMoney`).

## Notes d'implémentation

- **Ablations** : `viewDetail` rendue à l’administrateur seul, 3 rouges (fiche, lien du bien, parité) ; prédicat du front sans la capacité, 3 rouges ; départ et RIB en clair offerts à tous, 1 rouge.
- La parité jugeait la fiche du bailleur par `view`, qui est la ligne du carnet : elle ne pouvait pas voir l’écart. Elle la juge maintenant par `viewDetail`, avec une exception écrite pour l’interlocuteur du bailleur (TCK-2838).
- Capacités illisibles pour un agent : `/verification-indisponible`, comme les pages d’administration, et non un 404.
- Dans une agence suspendue, `owners.update` est verrouillée : la fiche se referme pour l’agent, pas pour l’administrateur.
