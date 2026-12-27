---
id: TCK-3606
title: "Un bail en cours occupe les nuits d'un bien loué à la nuit, et l'agence apprend les séjours qu'un bail recouvre"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-596, TCK-2747, TCK-3479]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  adr:
    - "docs/adr/0041-indisponibilites-et-echange-ical.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-300--un-bien-loué-par-un-bail-en-vigueur-reste--disponible--et-en-ligne"
tags: [api, front, booking, lease, ical, pistes]
---

## Objectif utilisateur

Personne ne réserve ni ne tient un séjour dans un logement qu'un bail occupe.

## Contexte

Réf : **P300.03** du fichier de pistes. La disponibilité lisait les séjours confirmés et les blocages, jamais les baux. L'ADR-0041 est amendé du 2026-12-25. Critère accordé : V7.

## Décision du porteur

> un bail `active` ou `terminating` hors vente compte comme occupé du début à la fin effective comprise (`BauxEnCours::finEffective`), dans `refus()` et `occupiedRanges()` ensemble, avec `booking.dates_unavailable`, et dans l'export iCal, « Indisponible » et sans donnée personnelle ; bail activé sur un séjour confirmé → l'agence est prévenue avant et après, sans refus, et le séjour n'est pas annulé ; tests : bail actif → nuits prises et demande refusée, après sa fin → libres, export, sens inverse ; spec : ADR-0041, écrite ou amendée par la session

## Hypothèses (mode sans humain)

- La règle vaut pour un séjour. Une candidature garde la sienne (TCK-2747) : elle se dépose, et la confirmation juge le bail, celui du candidat excepté. Le tunnel public d'un bien au mois passe par le même `assertAvailable()`.
- « Prévenue avant » : le formulaire du bail et le panneau de signature nomment les séjours confirmés sur ses dates. « Après » : un avis `lease.overlaps_confirmed_stays`, un par personne et par activation, renouvellement né actif compris.
- L'avis va à l'équipe du bien (comme un conflit d'import) et au négociateur du bail ; sans personne de l'agence parmi eux, à ses admins.
- Dans l'export, un bail sans fin bloque deux ans, puisqu'un évènement iCal d'une journée entière sans fin ne vaut qu'un jour.
- Le wolof porte le texte français (langue en pause).

## Delta attendu

- [x] `BauxEnCours::surLesNuits()`, lu par `refus()` et `occupiedRanges()` ; l'export iCal porte les baux.
- [x] `SejoursSousBail` : `confirmed_stays` de `GET /api/leases/defaults`, et l'avis à l'activation.
- [x] Front : `SejoursSousLeBail` au formulaire et au panneau de signature ; textes de l'avis.

## Critères d'acceptation

- [x] Bail actif → nuits prises, demande et confirmation refusées ; dernier jour compris, lendemain libre.
- [x] Préavis → libres après le départ ; sans fin → toutes prises ; brouillon, résilié, vente → aucune.
- [x] Export : la plage, « Indisponible », sans nom ni référence.
- [x] Bail activé sur un séjour confirmé → avis, bail actif, séjour intact.

## Hors périmètre

- Les plages d'un bail dans le calendrier d'hôte de `/app` et dans la carte « Nuits du bien ».

## Notes d'implémentation

- Ablation : garde « séjour seul », jugement du bail dans `refus()`, dans `occupiedRanges()`, export, avis à l'activation et au renouvellement, retirés un par un → `SejoursSousBailTest` rouge chaque fois ; remis, 14 verts.
