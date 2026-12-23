---
id: TCK-3110
title: "À la coupure du temps réel, les présences se vident ; à la reconnexion, le fil chargé est relu"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-252--fil-de-messagerie-et-temps-réel-face-à-un-participant-retiré-suspendu-ou-reconnecté"
tags: [front, temps-reel, messagerie, pistes]
---

## Objectif

Personne ne reste marqué « dans la conversation » sans connexion, et un message modifié pendant une
coupure reprend son texte au retour.

## Contexte

Réf : **P252.08** du fichier de pistes, `validé` en partie (V6).

`presence.ids` n'était vidé qu'au remplacement de la connexion. À la reconnexion, `useFilEnDirect` ne
relisait le fil chargé que si une coche était attendue.

## Décision du porteur

validé — les deux premiers points seulement : vider les présences quand la connexion passe à l'état `perdue`, et relire le fil chargé à la reconnexion ; reste : les signaux de l'archivage, de la sourdine et de la fermeture d'un fil, qui changeraient ADR-0129

## Reste à faire

les signaux de l'archivage, de la sourdine et de la fermeture d'un fil, qui changeraient ADR-0129

## Delta à produire

- [x] `moteur.ts` : à l'état `perdue`, les présences se vident et se publient.
- [x] `useFilEnDirect` : la reconnexion relit toujours les pages chargées.

## Critères d'acceptation

- [x] AC1 — présent, puis connexion perdue : la marque disparaît ; elle revient quand le canal rend sa
  liste.
- [x] AC2 — un message modifié pendant la coupure est relu à la reconnexion.

## Notes d'implémentation

- Avant correctif : 2 rouges. Ablations : 1 rouge chacune.
- L'état `connexion` (Pusher réessaie) ne vide rien : la décision ne vise que `perdue`.
