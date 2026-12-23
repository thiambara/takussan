---
id: TCK-3099
title: "L'effacement des numéros du pont à 90 jours ne rejoint plus qui est revenu dans l'application"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  models:
    - "docs/models-spec.md#134-messagerelay-"
  adr:
    - "docs/adr/0132-le-pont-whatsapp-et-sms-relaie-le-fil-et-les-liens-d-action-font-un-geste.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-253--pont-whatsapp-et-sms-et-liens-daction"
tags: [api, messagerie, pont, whatsapp, pistes, adr-0132]
---

## Objectif utilisateur

La personne qui a quitté WhatsApp pour écrire depuis l'application n'y est pas ramenée de force par une
tâche de nuit.

## Contexte

Réf : **P253.02** du fichier de pistes, `retenu · autonome` (A1 : ADR-0132 § 4, on cesse d'être joint dès
qu'on écrit depuis l'application, et la « Rétention » n'efface que le numéro).

`pont:effacer-numeros` posait `updated_at = now()` sur les relais effacés. Une invitation acceptée
paraissait alors plus récente que le dernier message de la personne, qui redevenait jointe.

## Contraintes strictes (métier)

- Aucune migration : pas de colonne de date d'acceptation (elle relèverait d'un choix de schéma, V4).
- Le numéro s'efface toujours à 90 jours, invitations comprises.

## Delta à produire

- [x] `EffacerLesNumerosDuPont` : n'écrit que `phone` sur les relais.
- [x] Test dans `FenetreEtRetentionDuPontTest`.

## Critères d'acceptation

- [x] AC1 — Accord, message depuis l'application, 96 jours, puis la commande : la personne n'est toujours
      pas jointe.
- [x] AC2 — Qui était joint l'est encore après la commande.
- [x] AC3 — Le numéro des deux invitations est effacé.

## Hors périmètre

- Les liens d'action : leur `updated_at` n'est lu par aucune règle, la commande continue de l'écrire.
- Le numéro auquel le relais écrit (P253.04, au porteur).

## Notes d'implémentation

- Rouge avant correctif : la personne revenue dans l'application passe de `null` à `joint`.
- Retirer `'updated_at' => now()` ne suffit pas : `Eloquent\Builder::update()` l'écrit de lui-même.
  Ablation : `toBase()` retiré, clé `updated_at` absente → 1 rouge.
- Aucune reprise de données : la table date du 2026-11-19, aucun relais n'a encore 90 jours.
