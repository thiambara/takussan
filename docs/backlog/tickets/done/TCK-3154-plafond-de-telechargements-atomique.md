---
id: TCK-3154
title: "Le plafond de téléchargements d'un lien de partage tient sous deux téléchargements simultanés"
status: done
phase: P2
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
    - "docs/models-spec.md#29-documentsharelink-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-260--coffre-de-documents"
tags: [back, documents, partage, pistes]
---

## Objectif utilisateur

Celui qui partage un document pour un seul téléchargement est sûr qu'il ne sort qu'une fois.

## Contexte

Réf : **P260.09** du fichier de pistes.

Le plafond se lisait à la validation du lien, puis le compteur montait sans condition : deux requêtes simultanées
passaient toutes les deux la lecture.

## Décision du porteur (déléguée)

> (plafond) l'incrément du compteur de téléchargements d'un lien est conditionnel et atomique, et rend `share_link.download_limit` dès que le plafond est atteint ; reste : V3, qui partage une pièce d'état des lieux ; et V7, offrir la publication d'un document de bien ou en retirer la lecture

## Contrat de données

`GET|POST /api/share/{token}/download`, inchangé : le refus est le 410 `share_link.download_limit` déjà rendu.

## Contraintes strictes (métier)

- Le téléchargement refusé n'est ni servi ni compté.
- `max_downloads` nul veut dire illimité.

## Delta à produire

- [x] `DocumentShareLinkService::recordDownload` : une mise à jour conditionnelle, qui refuse quand elle n'a rien pris.
- [x] Test : `DocumentShareLinkDownloadTest`.

## Critères d'acceptation

- [x] AC1 — Un autre téléchargement prend la dernière place après la lecture du lien : 410 `share_link.download_limit`,
  compteur au plafond.
- [x] AC2 — Sous le plafond, ou sans plafond, deux téléchargements croisés sont servis et comptés.

## Reste à faire

V3, qui partage une pièce d'état des lieux ; et V7, offrir la publication d'un document de bien ou en retirer la lecture

## Hors périmètre

- Les deux points de « Reste à faire », gardés par le porteur.

## Notes d'implémentation

- L'entrelacement du test passe par l'événement `retrieved` du modèle : l'autre téléchargement s'écrit entre le SELECT
  de `validate()` et l'écriture. Ce ne sont pas deux connexions ; l'atomicité elle-même tient à l'instruction unique.
- Ablations, trois mutants, tous rouges : condition retirée, refus retiré, « nul = illimité » oublié.
