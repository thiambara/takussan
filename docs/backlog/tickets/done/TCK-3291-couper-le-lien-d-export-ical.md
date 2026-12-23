---
id: TCK-3291
title: "Le lien d'export iCal d'un bien se coupe, et l'écran dit qu'il est actif"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#81-propertycalendarfeed-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-271--liens-porteurs-dont-lobjet-a-disparu"
  adr:
    - "docs/adr/0041-indisponibilites-et-echange-ical.md"
tags: [back, front, ical, calendrier, pistes]
---

## Objectif utilisateur

Qui gère un bien coupe le lien donné à une plateforme sans en créer un autre, et sait qu'un lien est actif avant de le
remplacer.

## Contexte

Réf : **P271.06** du fichier de pistes. La route n'avait que `POST` : couper demandait de générer un lien que personne
n'utiliserait, et l'écran ne disait qu'après coup que l'ancien était coupé. Règle : ADR-0041, amendement du 2026-12-23.

## Décision du porteur (déléguée à la session)

le personnel qui peut générer le lien d'export iCal lit s'il en existe un d'actif (un booléen, jamais l'empreinte ni l'adresse) ; l'écran prévient avant de générer que l'ancien lien sera coupé, et offre « Couper le lien » avec confirmation (`DELETE` sur la même route, sous le même droit que la génération) ; un lien coupé rend 404, et restaurer un bien supprimé ne rouvre que le lien qui n'a pas été coupé ; textes, en `fr` : « Un lien est actif. En générer un nouveau coupe l'ancien. » et « Couper le lien », en `en` : « A link is active. Generating a new one turns the old one off. » et « Turn off the link », et le texte français en `wo` ; tests : couper → 404 à l'ancienne adresse, compte sans le droit → 403 ; spec : ADR-0041, amendée par la session

## Contrat de données

- `GET /api/properties/{property}/ical-token` → `{data: {active: bool}}`.
- `DELETE /api/properties/{property}/ical-token` → 204.

## Contraintes strictes (métier)

- Les deux routes se jugent par `PropertyPolicy::update`, comme la génération.
- Ni l'adresse ni l'empreinte ne se relisent.

## Delta à produire

- [x] `PropertyIcalTokenController::show()` et `destroy()`, leurs routes, l'entrée de `PlatformAnyRouteExempt`.
- [x] Écran du calendrier : lien actif annoncé avant la génération, « Couper le lien » avec confirmation.
- [x] Tests : `IcalExportTest`, `PropertyCalendarPanel.lien-d-export.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Lien coupé : 404 à l'ancienne adresse ; un bien supprimé puis restauré ne la rouvre pas.
- [x] AC2 — Lien non coupé : un bien supprimé puis restauré le rouvre.
- [x] AC3 — Compte sans le droit : 403 à la lecture et à la coupure, et le lien répond encore.
- [x] AC4 — L'écran prévient avant de générer, et ne coupe que sur confirmation.
- [x] AC5 — État du lien non lu ou en échec : « Générer » reste fermé, et l'écran offre « Réessayer ».

## Hors périmètre

- La copie du flux qu'une plateforme a déjà lue.

## Notes d'implémentation

- Un texte n'était pas dans la décision, et la confirmation en demandait un : « Les plateformes qui lisent ce lien ne
  recevront plus vos dates. Il ne pourra pas être rétabli. »
- AC5 suit la règle de l'angle 269 : une lecture en échec n'est pas « aucun lien », et générer couperait alors le lien sans
  prévenir.
- Le test de la génération quitte `PropertyCalendarPanel.test.tsx`, qui simule les hooks, pour le nouveau fichier, qui passe
  par le réseau simulé.
- Ablations, toutes rouges : droit de lire, droit de couper, effacement de l'empreinte, annonce du lien actif, fermeture de
  « Générer », confirmation, retrait de l'adresse affichée.
