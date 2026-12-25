---
id: TCK-3693
title: "Les pièces d'un client se lisent et se partagent par le personnel qui lit sa fiche"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#110-documents--contrats"
    - "docs/features.md#16-crm--relation-client"
  models:
    - "docs/models-spec.md#22-document-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-309--champs-décriture-qui-nomment-un-objet-que-lauteur-ne-lit-pas"
tags: [back, documents, crm, authorization, pistes]
---

## Objectif utilisateur

L'agent à qui la fiche d'un client est refusée n'en ouvre ni n'en partage les pièces par un autre chemin.

## Contexte

Réf : **P309.03** du fichier de pistes.

## Décision du porteur

> à livrer en premier de l'angle : les pièces d'un client se lisent et se partagent par le personnel selon `CustomerPolicy::view`, en liste comme à l'unité et pour le lien public ; les autres lecteurs de l'ADR-0099 ne changent pas ; tests : agent à qui la fiche est refusée → ni liste, ni pièce, ni partage ; agent qui lit la fiche → inchangé ; spec : ADR-0099, amendée par la session

## Contrat de données

Existant, inchangé : `GET /api/documents` (cible `customer`), `GET /api/documents/{id}`, `POST /api/documents`, `POST /api/documents/{id}/share`, `PATCH /api/documents/{id}/visibility`.

## Contraintes strictes (métier)

- ADR-0099, amendement du 2026-12-25 : le personnel suit `CustomerPolicy::view` ; le sujet, l'auteur de la fiche et le téléverseur gardent leur lecture.
- La liste suit la lecture : la forme SQL et la forme PHP disent la même règle.
- Un dépôt refusé rend le 404 d'une fiche inconnue.

## Delta à produire

- [x] `DocumentPolicy` : la branche du personnel sur une fiche client, en lecture, en dépôt, en partage, en bascule, et sa forme SQL.
- [x] `CustomerResource` : le verdict des documents internes gardé par requête tient compte de l'auteur de la fiche.
- [x] Tests : `DocumentInterneLectureTest`, et les exceptions devenues inutiles de `GesteEtFicheParityTest` retirées.

## Critères d'acceptation

- [x] AC1 — Agent sans `crm.view_all` : liste vide, 403 sur la pièce, ses liens, son partage et sa bascule, interne ou visible ; dépôt : même 404 qu'une fiche inconnue.
- [x] AC2 — Le même agent, auteur de la fiche : tous ces gestes passent.
- [x] AC3 — Le téléverseur, encore du personnel actif, garde ses propres pièces en liste et à l'unité ; suspendu, non.

## Hors périmètre

- Le texte de `docs/features.md` § 1.10 (« seuls le personnel actif de l'agence… ») : à reporter par `/sync-specs`.

## Notes d'implémentation

- Un document interne garde son téléverseur pour lecteur, tant qu'il est du personnel actif (ADR-0099, amendement du 2026-11-12, § 3). La recherche, bornée aux téléversements de l'appelant, n'a donc ni filtre ni index à changer : pas de réimportation.
- Ablation : la policy d'avant → les deux tests neufs rouges ; huit exceptions de `GesteEtFicheParityTest` ne servaient plus.
