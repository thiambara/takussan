---
id: TCK-3123
title: "Radar : la publication réclamée espace ses reprises, et une annonce saisie avec ou sans www. n'a qu'une fiche"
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
    - "docs/features.md#212-radar--acquisition-dannonces"
  models:
    - "docs/models-spec.md#109-radarlisting-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-255--collecte-et-réclamations-du-radar"
tags: [api, radar, file, pistes, adr-0077]
---

## Objectif utilisateur

Une panne pendant la publication d'une réclamation n'occupe pas toute la file, et l'opérateur ne traite pas deux fois
la même annonce.

## Contexte

Réf : **P255.08** du fichier de pistes.

- `PublishClaimedRadarListings` se rejoue pendant 7 h, et il était le seul job du radar à fenêtre sans `backoff()` : une
  erreur durable le rejouait sans attendre.
- `canonicalUrl()` rendait deux URL pour la même annonce avec et sans `www.` : deux empreintes, deux fiches, deux
  extractions.

## Décision du porteur

> (1) `PublishClaimedRadarListings` reçoit le même `backoff()` que les autres jobs du radar à fenêtre de reprise ; (3) `canonicalUrl()` replie `www.` pour les seuls hôtes que les adaptateurs déclarent, et une annonce déjà enregistrée sous l'autre forme est encore reconnue, sans réécrire les empreintes existantes ; reste : (2) V3, l'effacement du texte des relances de réclamation, au porteur

## Contraintes strictes (métier)

- Aucune empreinte déjà écrite n'est modifiée.
- Un hôte qu'aucun adaptateur ne déclare sous ses deux formes n'est pas replié.
- La page se lit à l'adresse saisie : rien n'établit que les sites servent les deux formes.

## Delta à produire

- [x] `PublishClaimedRadarListings::backoff()`.
- [x] `RadarListingIntake` : `canonicalUrl()` replie `www.`, `findByUrl()` reconnaît les deux empreintes.
- [x] `RadarCrawler` : les deux recherches d'annonces connues (listes, sitemaps) par les deux empreintes.
- [x] Tests : `PublishClaimedRadarListingsTest`, `RadarListingStoreTest`, `RadarCrawlTest`, `RadarSitemapCrawlTest`.

## Critères d'acceptation

- [x] AC1 — Une erreur imprévue remet le job en file avec 10 s, puis 60 s, puis 300 s d'attente.
- [x] AC2 — Une annonce d'Expat-Dakar saisie avec puis sans `www.` (ou l'inverse) n'a qu'une fiche.
- [x] AC3 — Une fiche enregistrée avant ce ticket, sous l'une ou l'autre forme, est reconnue à la saisie et à la
      collecte ; son empreinte ne change pas.
- [x] AC4 — `www.coinafrique.com` et `coinafrique.com`, que l'adaptateur ne déclare pas, restent distincts.

## Reste à faire

> (2) V3, l'effacement du texte des relances de réclamation, au porteur

## Hors périmètre

- Réunir les fiches déjà en double.

## Notes d'implémentation

- **L'URL canonique ne sert plus d'adresse de lecture.** `source_url` garde l'hôte saisi : repliée, elle aurait fait
  lire toutes les annonces d'Expat-Dakar sur `expat-dakar.com`, dont rien n'établit qu'il serve les pages.
- Pour deux fiches déjà en double, celle en `www.` l'emporte : c'est celle que la collecte suivait.
- Aucune empreinte écrite n'est modifiée, mais une fiche neuve en `www.` reçoit désormais l'empreinte repliée. Revenir
  en arrière sur ce ticket ferait donc ressaisir ces fiches.
- Le premier test du sitemap restait vert sans la recherche par lot : la saisie rattrape une annonce connue, mais après
  coup, sans la relire. Il compte maintenant les relectures.
- Ablations, 1 rouge au moins chacune : `backoff()`, recherche par lot, recherche à l'unité, ordre de préférence, repli
  limité aux hôtes déclarés, adresse de lecture.
