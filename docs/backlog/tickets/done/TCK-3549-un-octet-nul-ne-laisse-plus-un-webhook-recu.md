---
id: TCK-3549
title: "Un octet nul ou hors UTF-8 ne laisse plus un webhook « reçu » pour toujours"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  adr:
    - "docs/adr/0051-lien-porteur-de-paiement-et-journal-des-webhooks.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-301--texte-reçu-avec-un-octet-nul-un-caractère-invisible-ou-de-lutf-8-invalide"
tags: [api, webhooks, bug, pistes]
---

## Objectif utilisateur

L'équipe voit tout webhook en échec, et peut le rejouer.

## Contexte

Réf : **P301.03** du fichier de pistes (A1). La vue expurgée est en `jsonb`, qui refuse l'octet nul : l'appel mourait à l'authentification, puis la fermeture réécrivait la même vue et échouait aussi. La ligne restait `received`, sans corps, ni rejouable ni signalée. ADR-0051 § 4 promet une ligne toujours fermée.

## Hypothèses (mode sans humain)

- L'octet nul disparaît de la vue ; un octet hors UTF-8 y devient `?`, pour que l'équipe voie qu'il manque quelque chose.

## Contraintes strictes (métier)

- Le corps gardé pour le rejeu et le traitement du paiement ne changent pas.

## Delta à produire

- [x] `WebhookPayloadRedactor` nettoie les valeurs et les clés de la vue, avant le masquage.
- [x] `WebhookJournal::annotate()` nettoie `external_id` et `event_type`.
- [x] `WebhookJournal::close()` abandonne une vue jamais écrite que la base refuse, et ferme la ligne.

## Critères d'acceptation

- [x] Accusé Mtarget `m\u00001`, numéro inconnu : 404, ligne `processed`, `matched_count = 0`, rejouable, corps intact.
- [x] Webhook Wave avec un octet nul dans `client_reference` : 200, ligne `processed`.
- [x] Une vue refusée par la base laisse une ligne `failed`, avec son corps, rejouable, et l'alerte d'échec part.
- [x] Un numéro coupé par un octet nul reste masqué.

## Hors périmètre

Le corps JSON illisible (P301.02) et l'octet nul dans les autres saisies (P301.04), qui attendent le porteur.

## Notes d'implémentation

- `external_id` et `event_type` avaient le même défaut, hors de la piste : écrits par `annotate()`, ils restaient « à écrire » sur le modèle et faisaient échouer la fermeture à son tour.
- Les deux écritures passent par `DB::transaction()` : sous le rejeu, déjà en transaction, un refus condamnerait sinon l'écriture suivante (25P02).
- Le test de la vue refusée remet un octet nul par un écouteur `updating` : le refus vient bien de PostgreSQL.
- Ablations, une par une : nettoyage retiré, 3 rouges ; repli de `close()`, point de sauvegarde et nettoyage d'`annotate()`, 1 rouge chacun.
