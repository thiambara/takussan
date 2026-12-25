---
id: TCK-3654
title: "Taper l'ancien nom d'un quartier ou d'une ville désigne ce lieu, au lieu de créer une proposition en double"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#90-geocity-"
    - "docs/models-spec.md#91-geoneighborhood-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-312--nom-de-lieu-saisi-ou-collecté-rattaché-après-un-renommage-ou-une-fusion"
tags: [back, geo, referentiel, biens, pistes]
---

## Objectif utilisateur

L'annonceur qui écrit le nom d'usage d'un quartier renommé place son bien dans ce quartier, et non dans un double que la console devrait fusionner.

## Contexte

Réf : **P312.01** et **P312.08** du fichier de pistes. Le résolveur, la file de modération, la garde du renommage et la recherche d'une ville par son nom ne lisaient que le nom courant. TCK-1080 et TCK-1169 (décisions du porteur) veulent qu'un ancien nom désigne toujours le lieu ; ADR-0062 § 5 veut qu'une saisie qui désigne un quartier existant soit ce quartier.

## Contraintes strictes (métier)

- Le nom courant l'emporte toujours sur un ancien nom.
- Un ancien nom porté par plusieurs quartiers n'en désigne aucun : la saisie reste une proposition. Un quartier fusionné compte pour sa cible.
- Un quartier refusé garde ses anciens noms : les retaper ne recrée pas la proposition.
- Les accents restent distincts (ADR-0062 § 1), sauf dans la file de modération, qui les ignore déjà.

## Delta à produire

- [x] `GeoNeighborhoodResolver::trouver()` : nom courant, puis `former_names`.
- [x] `QuartiersProches` : les anciens noms des quartiers approuvés comptent.
- [x] `GeoNeighborhoodModeration::renommer()` : `geo.name_taken` se juge par la clé du résolveur (tirets et apostrophes repliés, TCK-788).
- [x] `GeoAddressCanonicalizer::villeParNom()` : `geo_cities.former_names` quand aucune ville ne porte le nom, départagé par la région.

## Critères d'acceptation

- [x] AC1 — « Point E » renommé « Cité des Arts », bien créé à « point-e » : aucun quartier neuf, adresse à « Cité des Arts ».
- [x] AC2 — Même règle pour l'adresse libre rattachée par `GeoAddressAttacher`, et pour une proposition renommée puis refusée.
- [x] AC3 — Ancien nom commun à deux quartiers : proposition, comme avant.
- [x] AC4 — Renommer en « grand-yoff » quand « Grand Yoff » existe : 409 `geo.name_taken`.
- [x] AC5 — Ancien nom d'une ville : la ville, ou celle de la région donnée s'il y en a deux ; rien sinon.

## Hors périmètre

- Le champ du formulaire ne propose pas un ancien nom dans sa liste : le texte part, l'API le rattache.
- Les doubles déjà créés ne sont pas fusionnés d'office : la file de la console les signale désormais.

## Notes d'implémentation

- Ablations : comptage des porteurs, fusion ramenée à la cible et anciens noms de `QuartiersProches`, chacune retirée seule → 1 rouge. Avant correctif, 8 cas sur 10 étaient rouges sur le comportement.
- `sqlCle()` remplace l'expression recopiée dans le résolveur ; `RadarNeighborhoodMatcher` en a une copie (TCK-3660).
