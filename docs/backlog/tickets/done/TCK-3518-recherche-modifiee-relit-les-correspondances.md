---
id: TCK-3518
title: "Modifier un client ou un bien relit ses correspondances"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-591, TCK-2589]
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-298--geste-réussi-quune-page-rendue-au-serveur-ne-montre-pas"
tags: [front, crm, pistes]
---

## Objectif utilisateur

L'agent qui change le budget d'un client voit le nombre de biens qui correspondent à ce budget, pas à l'ancien.

## Contexte

Réf : **P298.04** du fichier de pistes. « ≤ 100 000 F » et « 12 biens correspondent » s'affichaient côte à côte : le compte, lu au navigateur sous une clé qui ne porte que l'identifiant, restait celui de l'ancienne recherche jusqu'à cinq minutes. Même motif côté bien, pour les clients rapprochés.

## Delta à produire

- [x] Fiche client modifiée : les biens correspondants se relisent.
- [x] Bien modifié : les clients rapprochés sont à relire à la prochaine ouverture de sa fiche.

## Critères d'acceptation

- [x] Recherche modifiée : le compte affiché passe de 12 à 1 quand l'API n'en rend plus que 1.
- [x] Bien enregistré, même si ses équipements ont été refusés : ses clients rapprochés sont à relire.
- [x] Bien refusé : rien n'est relu.

## Hors périmètre

- L'effet croisé (un client modifié, vu depuis la fiche d'un bien déjà ouverte, et l'inverse) : la piste ne vise que les deux clés de l'objet modifié.
- Le calcul du rapprochement et son texte.

## Notes d'implémentation

- Côté bien, l'invalidation est posée avant l'envoi des équipements : leur échec arrête la suite alors que le bien est enregistré.
- Avant le correctif : 3 rouges (le compte de la fiche, le bien enregistré, le bien enregistré aux équipements refusés).
- `PropertyForm` a maintenant besoin du client de requêtes : ses trois fichiers de tests passent à l'enveloppe commune.
