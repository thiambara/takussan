---
id: TCK-3323
title: "L'export du journal et l'archive du coffre se ferment avec le droit de leur demandeur"
status: done
phase: P1
family: securite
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
    - "docs/models-spec.md#29-bis-documentvaultarchive-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-275--ce-quun-membre-suspendu-ou-retiré-a-émis-et-qui-vit-après-lui"
  adr:
    - "docs/adr/0099-le-coffre-de-documents-la-liste-suit-la-lecture.md"
    - "docs/adr/0044-donnees-personnelles-chiffrement-journal-d-agence-registre-des-droits.md"
tags: [api, audit, documents, autorisation, pistes]
---

## Contexte

Réf **P275.02**. L'export différé du journal d'activité et l'archive préparée du coffre vérifiaient la signature et
l'identité du compte, pas son droit. Un administrateur suspendu ou retiré recevait encore le journal de l'agence.

## Décision du porteur

> le droit d'exporter se rejuge pour le couple demandeur et agence au début du travail et au téléchargement : refus en 403, aucun fichier ni courriel si le départ précède le travail ; le lien porte l'agence dans sa signature ; l'archive préparée du coffre rejuge de même l'accès au dossier au téléchargement ; les liens signés avant la livraison sont refusés, à redemander ; tests : actif 200, suspendu et retiré refusés, pour l'export et pour l'archive ; spec : ADR-0099, amendée par la session

## Critères d'acceptation

- [x] Demandeur suspendu ou retiré avant le travail : ni fichier, ni courriel.
- [x] Suspendu ou retiré après : le lien de l'export rend 403.
- [x] Le lien de l'export porte l'agence dans sa signature ; un lien signé sans elle rend 403.
- [x] Archive du coffre : 403 quand le profil de la demande n'est plus actif, ou que le dossier n'est plus dans le
  coffre du demandeur.
- [x] Actif : 200, quel que soit l'espace ouvert au moment du clic.

## Notes d'implémentation

- Le droit se juge dans l'agence du **lien** (`ActivityLogPolicy::exportOf`), pas dans l'espace actif. Une ablation
  qui juge l'espace actif rougit : le demandeur administre aussi une autre agence.
- Le lien de la console (`admin.audit.export.download`) ne porte pas d'agence et ne change pas : son middleware juge
  l'opérateur.
- L'archive se rejuge sous le profil de la demande, comme à la construction. Ses anciens liens restent valables, car
  la ligne en base porte déjà ce profil : ils passent par le même contrôle. Un travail dont le profil a été suspendu
  entre-temps échoue aussi.
- Le bailleur bloqué garde la lecture de ses dossiers (ADR-0108) : il redemande l'archive.
- Trois tests appelaient le travail d'export sous un super-admin sans agence, ce qu'aucune route ne permet plus depuis
  l'ADR-0144 : ils passent par un administrateur d'agence ou par l'export de la console. Un quatrième, sur le fichier
  d'un autre demandeur, prend deux administrateurs de la même agence.
