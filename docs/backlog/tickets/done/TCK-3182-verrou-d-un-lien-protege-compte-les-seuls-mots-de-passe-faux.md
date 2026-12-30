---
id: TCK-3182
title: "Le verrou d'un document protégé ne compte que les mots de passe faux, et dit quand revenir"
status: done
phase: P1
family: bug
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
    - "docs/models-spec.md#29-documentsharelink-"
  adr:
    - "docs/adr/0051-lien-porteur-de-paiement-et-journal-des-webhooks.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-264--routes-get-qui-écrivent"
tags: [documents, partage, pistes]
---

## Objectif utilisateur

Le destinataire d'un document protégé rouvre la page autant qu'il veut, et sait à quelle heure revenir quand le lien est verrouillé.

## Contexte

Réf : **P264.03** du fichier de pistes.

**Décision du porteur** : « seul un mot de passe envoyé et faux compte comme un essai ; un lien verrouillé rend 429 à toute ouverture, et l'écran dit « Trop d'essais » avec l'heure à laquelle revenir, sans relance automatique ; tests : dix ouvertures puis le bon mot de passe → 200 ; cinq mots de passe faux → 429 (ADR-0051, amendement du 2026-12-23) »

## Contrat de données

- `GET` et `POST /api/share/{token}`, lien verrouillé : 429 `share_link.too_many_attempts`, `retry_after` (secondes) dans le
  corps, et l'en-tête `Retry-After`.

## Contraintes strictes (métier)

- Le verrou ne change pas : 5 mots de passe faux par 15 minutes et par lien, toutes adresses confondues.
- L'essai reste compté avant d'être jugé (VERIF-602 m1) : une rafale ne dépasse pas la borne.

## Delta à produire

- [x] Une ouverture sans mot de passe lit le verrou, sans compter.
- [x] L'écran « Trop d'essais », avec l'heure, sans bouton de relance.

## Critères d'acceptation

- [x] AC1 — Dix ouvertures, puis le bon mot de passe : 200.
- [x] AC2 — Cinq mots de passe faux : 429 à la lecture comme avec le bon mot de passe, puis réouverture après la fenêtre.
- [x] AC3 — L'écran dit l'heure, à l'ouverture comme après un mot de passe, et n'envoie rien de plus.

## Hors périmètre

- La borne de lecture par adresse (30 par minute), qui garde l'écran d'erreur ordinaire.

## Notes d'implémentation

- Ablation : l'ouverture comptée de nouveau, AC1 rougit.
- L'en-tête `Retry-After` n'est pas exposé au navigateur : l'écran lit le corps. L'heure est arrondie à la minute au-dessus.
- `lockedTitle` et `lockedDescription` sont en français dans `wo.json`, à traduire.
