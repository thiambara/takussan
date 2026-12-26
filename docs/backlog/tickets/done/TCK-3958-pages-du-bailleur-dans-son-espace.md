---
id: TCK-3958
title: "Dans l'espace de bailleur, « Baux », « Interventions », l'agenda et « Biens » ne montrent que ses biens"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3952]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
    - "docs/features.md#14-location-longue-durée-baux"
    - "docs/features.md#18-maintenance--interventions"
  models:
    - "docs/models-spec.md#34-ownerprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-342--une-personne-deux-profils-dans-la-même-agence"
tags: [full, bailleur, profil-actif, baux, maintenance, agenda, biens, pistes]
---

## Objectif utilisateur

Un membre du personnel qui est aussi bailleur retrouve, dans son espace de bailleur, ses biens, ses baux, ses interventions et son agenda, et non ceux de toute l'agence.

## Contexte

Réf : **P342.09** du fichier de pistes. Ces pages choisissaient leur vue sur l'union des rôles, alors que le menu (ADR-0089), l'accueil et « Rapports » (ADR-0096) suivent déjà l'espace ouvert.

## Décision du porteur

> dans l'espace de bailleur d'une agence standard, « Baux », « Interventions » et l'agenda ouvrent la vue du bailleur d'après `resoudrePersona`, comme « Paiements », et ces trois pages comme « Biens » ne montrent que ce dont la personne est le bailleur, au sens de `BailleurDuBien` ; ceux de l'agence se retrouvent en changeant d'espace, par le sélecteur qui existe déjà, sans bouton neuf ; l'agenda reçoit un filtre de même sens, changer d'audience ne suffisant pas ; à faire après P342.06, dont le filtre sert aux interventions ; les droits de l'API, l'espace du personnel, l'hôte `individual` et le renvoi de l'administrateur vers « Argent » (TCK-2749) ne changent pas ; aucune migration, aucun texte neuf ; tests : un agent aussi bailleur et un administrateur aussi bailleur, chaque page sous chacun des deux profils ; bailleur seul et agent seul → inchangés

## Contrat de données

- `filter[as_landlord]=1` : existe sur les interventions (TCK-3952) ; à ajouter sur `GET /api/leases`, `GET /api/properties` et `GET /api/properties/portfolio-summary`.
- `as_landlord=1` sur `GET /api/calendar`.

## Contraintes strictes

- Le filtre ne fait que restreindre la portée de lecture : il n'ouvre aucune ligne.
- Le filtre ne part que pour qui est du personnel ET bailleur, dans son espace de bailleur. Le bailleur seul garde ses requêtes d'aujourd'hui (il lit aussi le bail dont il est locataire).
- L'agence d'un administrateur est lue : seule une agence lue `standard` ouvre la vue du bailleur ; `individual` ou illisible, rien ne change.

## Delta à produire

- API : `AsLandlordFilter` sur `Lease` (`landlord_id`) et `Property` (`user_id`) ; `as_landlord` dans `IndexCalendarRequest` et `CalendarEventCollector`, sur les cinq types.
- Front : les quatre pages, et les lectures qu'elles montent (biens libres et choix du bien de l'agenda compris).

## Hypothèses

- Une tâche de l'agenda n'est « dont il est le bailleur » que si elle porte sur un de ses biens, ou sur une réservation d'un de ses biens. Ses tâches sans parent ou sur un client restent dans l'espace du personnel.
- L'abonnement iCal est celui du personnel (ADR-0034 § 2) : la vue du bailleur ne le propose pas.
- « Biens » garde ses gestes et le quota, que les droits de la personne ouvrent. Le titre suit le menu (« Mes biens »), et les filtres d'agence (« Tous les bailleurs », « Mes biens ») disparaissent d'une liste qui n'a que ses biens.
- `?filter[lease_id]=` d'« Interventions » reste la liste d'un bail nommé, quel que soit l'espace (TCK-2919).

## Critères d'acceptation

- [x] API : pour un agent et un administrateur aussi bailleurs, le filtre rend leurs seuls biens, baux et évènements ; sans lui, ceux de l'agence.
- [x] API : un agent qui a saisi un bien sans en être bailleur ne lit rien sous le filtre.
- [x] Front : chaque page, sous chacun des deux profils, pour les deux doubles.
- [x] Front : bailleur seul, agent seul et hôte `individual` : mêmes vues, mêmes requêtes.

## Hors périmètre

- Les droits de lecture de l'API, « Paiements », et l'espace du personnel.

## Notes d'implémentation

- Une seule règle décide pour les quatre pages : `dansSonEspaceDeBailleur` (`src/lib/profil/espace-de-bailleur.ts`). « Paiements » garde la sienne : l'administrateur y est mené à « Argent » avant elle (TCK-2749).
- Ablations, une mutation à la fois : API, 4 mutations, 4 rouges ; front, 16 mutations, 16 rouges. Le compte des séjours du jour, lu à part par l'agenda, avait d'abord survécu : un cas (`?types=visit`) le tient.
- Le profil lu est `active_profile_id` de `/api/auth/me`, pas le cookie : c'est celui sous lequel l'API juge.
- Pages non ouvertes dans un navigateur.
