---
id: TCK-3982
title: "Le bien saisi par un agent aussi bailleur dit s'il est à lui ou à l'agence"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-997, TCK-999, TCK-3978]
blocks: [TCK-3984]
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#34-ownerprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-342--une-personne-deux-profils-dans-la-même-agence"
tags: [back, front, biens, bailleur, reversement, pistes]
---

## Objectif utilisateur

L'agent ou l'administrateur qui est aussi bailleur de son agence dit, à la saisie, si le bien est à lui ou à l'agence. Un bien de l'agence ne devient plus le sien en silence, et se transfère au vrai bailleur.

## Contexte

Réf : **P342.01** du fichier de pistes. « Bailleur » se déduisait du seul profil du titulaire : le bien saisi pour l'agence par une personne qui est les deux passait dans son portefeuille, et son transfert était refusé. ADR-0036, amendement du 2026-12-26, points 1 à 3.

## Décision du porteur

> le bien garde à qui il est quand son titulaire est à la fois du personnel et bailleur : une colonne neuve sur `properties` dit « gardé par l'agence » ; la saisie demande « à moi » ou « à l'agence » au seul auteur qui est les deux, et sans réponse le bien est à l'agence, comme l'écran le dit déjà ; un profil de bailleur qui n'est plus actif ne rend jamais titulaire d'un bien neuf : il est à l'agence ; le bail né de ce bien porte la même réponse ; un bien gardé par l'agence n'a pas de bailleur (`BailleurDuBien`, `tenuParUnBailleur`, carnet, portefeuille, relevé), se transmet à la passation et se transfère à un bailleur, ce qui efface la marque ; le bénéficiaire suit alors la règle du personnel (ADR-0036, amendement du 2026-10-25) ; les biens déjà saisis ne sont pas réécrits ; une seule règle, lue par tous ; amendement d'ADR-0036 ; tests : double « à l'agence » → absent de son portefeuille de bailleur, transfert 200, compté à son départ ; « à moi » → son bien, transfert refusé ; ancien bailleur → à l'agence ; agent seul et bailleur seul → aucune question, rien ne change ; reste : les biens déjà saisis par une personne qui était déjà les deux, dont rien ne dit à qui ils sont ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `properties.held_by_agency` et `leases.held_by_agency`, booléens, faux par défaut (migration neuve, `down()` écrit). Ni servis, ni acceptés par l'API.
- `POST /api/properties` : forme inchangée. « À moi » est `owner_id` = le compte de l'auteur, admis depuis TCK-3978 ; sans `owner_id`, le bien est à l'agence.

## Contraintes strictes (métier)

- Une seule règle, `BailleurDuBien`, lue par tous : la ligne qui porte la marque est un paramètre obligatoire.
- Un bien gardé se comporte partout comme le bien saisi par un agent seul : les règles du personnel ne changent pas.
- Une pièce gardée se reverse à un titulaire du personnel actif seulement, et n'entre pas dans un relevé de bailleur.

## Delta à produire

- [x] Migration, modèles, `BailleurDuBien`, `TitulaireALaSaisie::gardeParLAgence()` (saisie, copie, annonces du Radar).
- [x] Transfert (efface la marque du bien et des brouillons), bail créé, aperçu et renouvellement (la portent), portefeuille du personnel, carnet, départ du bailleur, résumé du lundi, démarrage, plafond de travaux.
- [x] `PiecesGardees` : reversement, relevé, solde, reprises, avis de relevé, tableau de bord.
- [x] `ChoixDuBailleur` : la question et « À moi », en `fr` et `en`, français en `wo`.

## Critères d'acceptation

- [x] AC1 — Double sans réponse : bien gardé, absent de son portefeuille de bailleur, compté à son départ de l'équipe, transfert 200 qui efface la marque.
- [x] AC2 — « À moi » : son bien, transfert 422 `property.owner_transfer_forbidden`.
- [x] AC3 — Ancien bailleur encore du personnel : à l'agence. Agent seul et bailleur seul : rien ne change, aucune question.
- [x] AC4 — Le bail né du bien porte la même réponse.
- [x] AC5 — Relevé, versé, solde et reprises du bailleur sans les pièces gardées ; reversement mêlé : seule sa part compte ; titulaire suspendu du personnel : ses pièces gardées attendent.
- [x] AC6 — L'écran pose la question au seul auteur qui est les deux, même s'il ne peut désigner personne d'autre.

## Reste à faire

- les biens déjà saisis par une personne qui était déjà les deux, dont rien ne dit à qui ils sont ; textes en `fr` et `en`, texte français en `wo`

## Hors périmètre

- La raison sociale du bailleur imprimée sur un document (`OwnerProfile::companyNameOf`) se lit encore au seul profil du titulaire, bien gardé compris.
- « Changer le titulaire » vers le titulaire actuel d'un bien gardé (« en fait, il est à moi ») est admis par l'API.

## Notes d'implémentation

- L'amendement d'ADR-0036 était déjà écrit par le porteur.
- **La part gardée d'un reversement** se retranche du versé du bailleur. Sans cela, un reversement qui mêle ses pièces et celles de l'agence laissait un solde négatif, donc une fausse dette. Le calcul est une expression SQL (`PiecesGardees::partSql()`) : aucune requête de plus au tableau de bord.
- Une pièce de séjour suit le bien. Après un transfert, le bien n'est plus au double : ses pièces déjà versées se reconnaissent à ce que le titulaire n'est plus le bénéficiaire.
- Un modèle chargé sans la colonne la relit en base : une sélection partielle ne rend pas un bien à qui il n'est pas.
- Ablations : la marque jamais posée → 9 rouges ; `restreindre()` sans la marque → 2 ; la part gardée non retranchée → 2 ; l'exclusion du titulaire sans personnel → 1 ; l'écran sans « à moi » → 3.
