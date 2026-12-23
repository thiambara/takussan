---
id: TCK-3316
title: "Sous impersonation, aucune pièce d'identité ne se lit, quel que soit son porteur"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-276--gardes-tenues-par-une-liste-de-chemins-écrite-à-la-main"
tags: [back, front, impersonation, documents, pistes]
---

## Objectif utilisateur

Que l'opérateur en session ne lise ni la pièce d'un candidat, ni celle de son garant, comme il ne lit déjà plus celle d'un profil.

## Contexte

Réf : **P276.03** du fichier de pistes. TCK-697 ne retirait que les pièces de PROFIL. Celles d'un dossier de réservation, portées par la réservation, s'ouvraient. La règle est celle d'[ADR-0055](../../../adr/0055-l-impersonation-ouvre-une-session-en-lecture-seule-et-journalisee.md) § 3, amendée le 2026-12-23.

## Décision du porteur

« sous impersonation, toute pièce (`isPiece()`) est refusée quel que soit son porteur, garant compris : fiche, liste, coffre, et dossier de réservation, qui rend l'état des pièces sans nom de fichier ni identifiant ; aucune URL signée n'est émise ; tests : candidat et admin d'agence → 403 sous session, 200 sous leur propre jeton, pièce du garant comprise, document ordinaire toujours lisible ; spec : ADR-0055 § 3, amendée par la session »

## Delta à produire

- [x] `Document::scopeExcludingPieces()`, la forme SQL de `! isPiece()`.
- [x] `DocumentPolicy::pieceFermeeParLaSession()`, et sa forme SQL posée par chaque portée de la policy : listes, coffre, recherche, comptes et documents récents en héritent. Les deux copies de `DocumentController` et `DocumentVault` partent.
- [x] `BookingDossierItemResource` : l'état de la pièce reste, `document` est nul.
- [x] `CustomerResource` : `include=documents` passe par la même question.
- [x] Front : une pièce reçue sans document se lit « Reçue le … », sans « Ouvrir » ni « Demander ».

## Critères d'acceptation

- [x] AC1 — Candidat et admin d'agence, sous session : 403 sur la pièce d'identité du candidat et sur celle du garant ; sous leur propre jeton : 200.
- [x] AC2 — Aucune pièce dans `documents` (quatre portées), `me/document-vault`, `dashboard/tenant`, la fiche client et le compte d'un bail.
- [x] AC3 — Le dossier dit « reçue » et sa date, sans nom ni identifiant.
- [x] AC4 — Un document ordinaire reste lisible.

## Hors périmètre

- Le lien signé 30 minutes d'un document ORDINAIRE : fuite connue, toujours dans `FUITES_TOLEREES`.

## Notes d'implémentation

- `GET /api/documents/{id}` d'un document ordinaire signe encore une URL qui survit à la session. La garde ne le voyait que par les pièces : la cible porte désormais un document ordinaire avec son fichier.
- `DocumentVaultImpersonationTest` attendait la CNI du locataire dans son coffre de session : la décision l'inverse.
- Ablation : sept mutants (règle limitée aux profils, chacune des quatre portées, la fiche client, le dossier) → tous rouges ; front, ancien composant → 1 rouge sur 15.
