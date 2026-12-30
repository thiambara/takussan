---
id: TCK-3148
title: "Un dépôt de document dont le fichier ne s'écrit pas ne laisse rien en base"
status: done
phase: P1
family: back
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#110-documents--contrats"
  models:
    - "docs/models-spec.md#22-document-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-260--coffre-de-documents"
tags: [back, documents, medias, pistes]
---

## Objectif utilisateur

La personne dont le dépôt échoue recommence sans laisser de document vide à côté du bon.

## Contexte

Réf : **P260.06** du fichier de pistes.

`POST /api/documents` créait la ligne, puis rangeait le fichier, sans transaction. Un fichier refusé (422) ou un disque
en panne (500) laissait un document sans fichier, et chaque nouvel essai en ajoutait un.

## Contraintes strictes (métier)

- Codes de réponse inchangés : 422 `media.file_rejected`, 500 quand l'écriture lève.
- Les contrôles d'autorisation et de visibilité restent avant toute écriture.

## Delta à produire

- [x] `DocumentController::store` : la ligne et son fichier dans une même transaction.
- [x] Tests : `DocumentTest`, disque absent de la configuration et disque dont l'écriture lève.

## Critères d'acceptation

- [x] AC1 — Disque absent : 422 `media.file_rejected`, aucun document ni média en base.
- [x] AC2 — Écriture qui lève : erreur serveur, aucun document ni média en base.

## Hors périmètre

- Les autres dépôts qui créent un `Document` puis son fichier (dossier de réservation, pièces de profil).

## Notes d'implémentation

- La recherche n'indexe pas un document annulé là où `SCOUT_AFTER_COMMIT=true` : le développement et le gabarit de
  production le posent.
- Ablation : transaction remplacée par un simple appel, les deux cas rougissent (un document reste).
- Panne réelle de R2 non jouée : l'écriture est simulée par un adaptateur qui lève.
