---
id: TCK-3496
title: "Un plafond IA par agence vidé à la console ne reprend plus celui de l'environnement"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-2979]
blocks: []
spec_refs:
  features:
    - "docs/features.md#211-socle-ia"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-292--réglages-gardés-en-base-face-à-une-entrée-de-configuration-ou-de-code-retirée-ou-renommée"
tags: [api, ia, reglages, super-admin, pistes]
---

## Objectif utilisateur

L'opérateur de la plateforme qui vide le plafond IA par agence obtient ce que l'écran lui dit : aucun plafond par agence.

## Contexte

Réf : **P292.02** du fichier de pistes. `getValue()` et `toPayload()` lisaient `valeur ?? défaut` : une valeur vide enregistrée se confondait avec « jamais réglé ». Critère accordé : V7 (ce que fait un plafond vidé, deux textes se contredisaient).

## Décision du porteur

> valeur vide enregistrée = aucun plafond par agence ; aucune ligne = la clé d'environnement ; le plafond global et ceux par usage restent ; la distinction vaut pour toute clé `nullable`, dans `getValue()` et `toPayload()` ; tests : clé d'environnement à 1 $, valeur vidée → aucun plafond, aucune ligne → 1 $, plafond global toujours tenu ; l'action de déploiement est corrigée par la session ; spec : ADR-0131 § 8, écrite ou amendée par la session

## Hypothèses (mode sans humain)

- Sur une clé non `nullable`, une ligne vide reste sans effet et rend le défaut.

## Delta à produire

- `PlatformSettingService` : une seule règle, `valeurOuDefaut()`, lue par `getValue()` et `toPayload()`.

## Critères d'acceptation

- [x] Clé d'environnement à 1 $, valeur vidée : aucun plafond par agence, et l'écran reçoit `value: null`.
- [x] Aucune ligne : 1 $.
- [x] Le plafond global bloque toujours, champ vidé ou non.

## Hors périmètre

- L'action de déploiement `2026-11-19-plafond-ia-par-agence.md` et l'ADR-0131 § 8 : la décision les confie à la session du porteur. Tant que l'action n'est pas corrigée, sa phrase « Vider le champ rend la main à la clé » est fausse.
- La console n'a plus de geste pour revenir à la clé d'environnement : la mesure du 2026-12-24 l'avait dit.

## Notes d'implémentation

- `late_fees.cap_percent`, l'autre clé `nullable`, a `null` pour défaut : rien ne change pour elle.
- Ablation : `toPayload()` rendu à l'ancienne lecture, le test rend « 1.00 » au lieu de `null`.
