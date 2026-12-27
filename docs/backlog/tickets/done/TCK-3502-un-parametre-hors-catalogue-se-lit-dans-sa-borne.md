---
id: TCK-3502
title: "Un paramètre plateforme sorti du catalogue se lit dans sa borne ou à son défaut, et le journal le dit une fois"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-651, TCK-3496]
blocks: []
spec_refs:
  features: []
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-292--réglages-gardés-en-base-face-à-une-entrée-de-configuration-ou-de-code-retirée-ou-renommée"
tags: [api, reglages, super-admin, pistes]
---

## Objectif utilisateur

Un déploiement qui resserre une borne ou retire une option ne laisse plus la plateforme appliquer une valeur que son propre écran refuserait.

## Contexte

Réf : **P292.08** du fichier de pistes. Une valeur n'était jugée qu'à l'écriture ; `getValue()` rendait ensuite 500 jours pour un maximum de 90, « moitie » ou « GBP ». Critère accordé : V1 (réglages d'argent ramenés à la lecture).

## Décision du porteur

> `getValue()` ramène un nombre dans sa borne et rend le défaut pour une option inconnue, avec un avertissement au journal, une fois par clé et non à chaque lecture ; la base n'est pas réécrite ; les tarifs orphelins restent hors de la liste ; tests : 500 jours pour 90 → 90, « moitie » et « GBP » → les défauts, valeurs admises intactes

## Hypothèses (mode sans humain)

- Sous un plancher exclu (`gt:0`), il n'y a pas de borne à rendre : le défaut.
- Une liste d'options qui en contient une inconnue rend le défaut entier, pas la liste amputée.
- « Une fois par clé » : une fois par clé et par écart, retenue par le cache. Une autre valeur fautive, plus tard, se dit à son tour.
- Une valeur ni nombre ni option (booléen, échéances de relance, forme non numérique) est rendue comme avant.

## Delta à produire

- `EditablePlatformSettings::ramener()`, lu par `PlatformSettingService::getValue()` ; avertissement `platform_settings.hors_catalogue`.

## Critères d'acceptation

- [x] 500 jours pour un maximum de 90 : 90. « moitie » et « GBP » : les défauts.
- [x] Un montant en dollars ramené reste une chaîne décimale (ADR-0086).
- [x] Trois lectures, un seul avertissement ; la ligne en base est inchangée.
- [x] Les valeurs admises sont rendues intactes, type compris.
- [x] Un cache indisponible ne casse pas la lecture.

## Hors périmètre

- `toPayload()` (console et réglages publics) montre toujours la valeur en base : la décision ne nomme que `getValue()`. Une devise par défaut retirée du catalogue s'afficherait donc encore telle quelle.
- Les tarifs orphelins d'un fournisseur IA retiré restent hors de la liste, comme décidé.

## Notes d'implémentation

- Les lecteurs qui appellent déjà `clamp()` gardent leur appel : il vaut pour la ligne d'agence, que `getValue()` ne lit pas.
- Ablations : sans le retour en chaîne, le plafond IA devient un `float` ; sans la mémoire du cache, un avertissement par lecture.
