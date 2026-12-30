---
id: TCK-3699
title: "Le bailleur choisit le locataire de son bail parmi les clients de ses réservations et de ses baux"
status: done
phase: P2
family: full
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
    - "docs/models-spec.md#5-booking"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-309--champs-décriture-qui-nomment-un-objet-que-lauteur-ne-lit-pas"
tags: [back, front, leases, authorization, pistes]
---

## Objectif utilisateur

« Nouveau bail » mène le bailleur jusqu'au bail : il choisit son locataire parmi ses propres clients, sans accès au CRM. S'il n'en a aucun, l'écran le dit et le renvoie vers l'agence.

## Contexte

Réf : **P309.02** du fichier de pistes.

## Décision du porteur

> après P309.01 : le bailleur choisit le locataire parmi les clients de ses propres réservations et de ses baux, sans accès au CRM ni création de fiche ; sans aucun client à proposer, l'écran le dit et renvoie vers l'agence ; tests : la liste ne rend que ces clients ; client hors liste → refus ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0031, amendée par la session

## Contrat de données

Neuf : `GET /api/leases/tenant-options?property_id=&search=` → `{ data: [{ id, first_name, last_name, user_id }] }`, 50 au plus, triés par nom. Ni téléphone ni e-mail.

Sans droit d'ouvrir un bail sur ce bien, ou bien absent : 403, comme `GET /api/leases/defaults`.

## Contraintes strictes (métier)

- ADR-0031, amendement du 2026-12-25, point 1 : sans accès au CRM ni création de fiche.
- Les clients de ses réservations et de ses baux, de tout statut, et de l'agence du bien quand il en a une (TCK-2285).
- La liste et la création jugent par la même méthode, `ClientCite::duBailleur()`.

## Delta à produire

- [x] Route, requête et contrôleur de lecture.
- [x] `LeaseService::prepare()` admet ces clients pour le bailleur du bien.
- [x] Formulaire : la liste du bailleur dépend du bien choisi ; le lien vers la création d'une fiche, qui lui rendait 403, est retiré.
- [x] Textes en `fr` et `en`, texte français en `wo`.
- [x] Tests : `ClientCiteTest`, `CreateLeaseForm.locataires-du-bailleur`.

## Critères d'acceptation

- [x] AC1 — Avec et sans agence : la liste rend le candidat et le locataire de ses autres biens, et eux seuls ; le bail de chacun → 201 ; leur fiche → 403.
- [x] AC2 — Client du CRM, candidat ou locataire d'un autre bailleur : absent de la liste, bail → 403.
- [x] AC3 — Son client dans une autre agence que celle du bien : ni proposé, ni admis.
- [x] AC4 — Autre bailleur, bien inconnu ou omis : liste → 403.
- [x] AC5 — Sans aucun client : l'écran le dit, renvoie vers l'agence, sans lien vers une fiche.

## Hors périmètre

- Les garants : la liste des garants du bailleur ne change pas.
- Une fiche ajoutée par le bailleur avant TCK-591 reste admise au bail (`ClientsLisibles`), mais n'est plus proposée.

## Notes d'implémentation

- Le message dit de demander le bail à l'agence, pas la fiche : une fiche créée par l'agence n'entrerait pas dans la liste du bailleur.
- `ImpersonationReadSweepTest` : la route neuve est lue par le balayage, paramètre garni.
- Ablation : clients non bornés à l'agence du bien → 1 rouge ; exception retirée de `LeaseService` → 2 rouges ; formulaire relié aux fiches de l'agence → 1 rouge.
