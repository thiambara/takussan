---
id: TCK-3967
title: "Modifier la fiche d'un client sans nom ou sans contact, sans rien inventer"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
  models:
    - "docs/models-spec.md#7-customer"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-343--valeurs-inchangées-que-lenregistrement-rejuge"
tags: [front, crm, pistes]
---

## Objectif utilisateur

L'agent corrige la profession d'un client dont il ne connaît pas le nom de famille, sans en inventer un.

## Contexte

Réf : **P343.02** du fichier de pistes. L'application crée elle-même des fiches sans nom (demande signée d'un seul mot, compte créé par téléphone) ; le schéma du formulaire, commun à la création, refusait ensuite toute modification. L'API les accepte déjà.

## Décision du porteur (déléguée)

> en édition seulement, le prénom, puis le nom, n'est exigé que s'il était rempli dans la fiche lue ou si la personne vient de le modifier, et « e-mail ou téléphone » que si la fiche lue avait l'un des deux ; vider un nom rempli, ou retirer le dernier contact, reste refusé avec les messages actuels ; un champ non exigé n'est plus marqué obligatoire ; les formulaires de création ne changent pas, l'API non plus ; aucun texte neuf ; tests : les quatre fiches du constat, profession seule modifiée → un envoi qui ne porte qu'elle, puis nom vidé et dernier contact retiré → refus

## Delta à produire

- Front : un schéma d'édition, déduit de la fiche lue ; la création garde le sien.

## Critères d'acceptation

- [x] Fiche nommée, au seul prénom, sans nom, sans contact : profession seule modifiée → un envoi qui ne porte qu'elle.
- [x] Nom rempli puis vidé, dernier contact retiré → refus, messages actuels.
- [x] Un champ non exigé n'est pas marqué obligatoire, sur la page comme dans la feuille.

## Notes d'implémentation

- Le schéma se recalcule sur la fiche relue : un nom ajouté par un collègue pendant la saisie devient exigé.
- Schéma et formulaire d'avant : 6 rouges sur 9 dans `CustomerForm.effacement.test` ; la fiche nommée, le dernier contact retiré et l'effacement de TCK-1347 sont des témoins, verts avant comme après.
