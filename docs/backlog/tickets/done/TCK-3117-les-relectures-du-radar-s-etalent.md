---
id: TCK-3117
title: "Les relectures d'un passage du radar s'étalent dans le temps au lieu de se relâcher toutes ensemble"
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
    - "docs/models-spec.md#113-radarcrawlrun-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-255--collecte-et-réclamations-du-radar"
tags: [api, radar, performance, file, pistes, adr-0087]
---

## Objectif utilisateur

Une collecte qui relit beaucoup d'annonces ne retarde plus les autres travaux de la file `default`.

## Contexte

Réf : **P255.04** du fichier de pistes, `retenu · autonome` (A2 : moins de passages, mêmes pages lues).

Un passage par sitemap mettait jusqu'à 300 `RefreshRadarListing` en file d'un coup. Une seule lecture par
domaine est permise à la fois : les autres se relâchaient du même délai et revenaient ensemble, soit environ
N²/2 passages sur le worker qui sert aussi `notifications-urgent`.

## Contraintes strictes (métier)

- Les mêmes annonces sont relues, dans le même ordre, sous le même plafond.
- Le délai minimal entre deux lectures d'un domaine ne change pas.

## Delta à produire

- [x] `RadarCrawler` : un délai de mise en file selon le rang de la relecture.
- [x] Test dans `RadarSitemapCrawlTest`, sur la vraie file `database`.

## Critères d'acceptation

- [x] AC1 — 40 relectures, pages instantanées ou de 2 s : chacune est lue, en 48 passages au plus.

## Reste à faire

- Les annonces neuves (200 au plus par passage) : `ExtractRadarListing` se relâche de même sur la file `ai`.

## Notes d'implémentation

- L'écart est de **deux** fois `radar.fetch.min_delay_seconds`, et non d'une comme l'écrivait la mesure de la
  piste. Le créneau se compte depuis la fin de la lecture, et le worker ne regarde une file vide que toutes
  les 3 s. Passages mesurés pour 40 relectures, dans ces conditions :

  | Écart entre deux relectures | Page instantanée | Page de 2 s |
  |---|---|---|
  | aucun (code d'origine) | 860 | 860 |
  | 1 × le délai (5 s) | 213 | 370 |
  | 2 × le délai (10 s) | 41 | 42 |

- La dernière des 300 relectures part donc après 50 minutes, contre 25 au mieux avant ; la fenêtre du job est
  de 6 h.
- Des pages qui prendraient durablement plus de 5 s feraient revenir une partie des relâchements.
- La sonde de file ne voit pas ces jobs en retard : `HealthcheckService` ne compte que ceux dont
  `available_at` est passé.
