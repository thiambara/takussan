---
id: TCK-3201
title: "La pièce d'un état des lieux suit la lecture et l'écriture de sa fiche"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-3199]
blocks: []
spec_refs:
  features:
    - "docs/features.md#110-documents--contrats"
  models:
    - "docs/models-spec.md#24-inventory-"
    - "docs/models-spec.md#22-document-"
  adr:
    - "docs/adr/0138-qui-peut-lire-s-ecrit-une-fois-pour-la-liste-et-la-fiche.md"
    - "docs/adr/0099-le-coffre-de-documents-la-liste-suit-la-lecture.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-257--qui-peut-lire-et-gestes-de-la-fiche"
tags: [api, documents, etat-des-lieux, autorisation, isolation, pistes]
---

## Objectif utilisateur

Qui ouvre un état des lieux en ouvre aussi les pièces, et personne d'autre, même quand le bien est supprimé.

## Contexte

Réf : **P257.02** du fichier de pistes.

`DocumentPolicy` recopiait la règle de l'état des lieux, avec le bien lu hors corbeille et sans la branche du locataire.

## Décision du porteur

> qui lit l'état des lieux lit ses pièces, par la règle de lecture de la fiche porteuse, bien en corbeille compris ; l'ajout d'une pièce suit la règle d'écriture de P257.01, à livrer avec ou après elle ; test de parité entre la fiche et sa pièce

## Contraintes strictes (métier)

- La policy, la liste SQL et le filtre de la recherche rendent le même ensemble.

## Delta à produire

- [x] `DocumentPolicy` : lecture par `InventairesLisibles::peut`, ajout par `InventoryPolicy::update`.
- [x] Règle du téléverseur (policy, SQL, index) sur l'agence du bien, corbeille comprise.
- [x] Index : le locataire de l'état des lieux est le sujet de ses pièces ; l'observateur le réindexe.
- [x] `PiecesDeLEtatDesLieuxTest`.

## Critères d'acceptation

- [x] AC1 — La pièce rend le statut de sa fiche, pour huit acteurs, bien en place et en corbeille.
- [x] AC2 — Joindre une pièce est permis à qui peut modifier l'état des lieux, et à lui seul.
- [x] AC3 — L'agent parti perd la pièce qu'il a déposée, en fiche, en liste et en recherche.

## Hors périmètre

- Les pièces d'une réservation dont le bien est en corbeille : le bailleur y perd aussi la fiche, donc la parité tient.

## Notes d'implémentation

- **Le locataire lit désormais les pièces de son état des lieux**, bien en place compris : il lit la fiche, et la décision ne
  fait pas d'exception. `DocumentVaultPrimedVerdictParityTest` figeait l'inverse ; son attendu suit la décision.
- `RechercheDocumentsPariteSqlMoteurTest` figeait la pièce « bien supprimé » lisible de tout téléverseur : c'était le défaut.
- `app/Models/Document.php` entre dans l'empreinte `.search-shape` : le prochain déploiement réimporte l'index, rien à faire à
  la main.
- Cinq ablations, au moins un rouge chacune (lecture, ajout, agence de la policy, agence du SQL, agence de l'index).
