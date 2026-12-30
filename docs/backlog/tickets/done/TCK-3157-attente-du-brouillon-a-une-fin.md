---
id: TCK-3157
title: "L'attente d'un brouillon se termine même si le signal d'arrivée se perd"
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
    - "docs/features.md#17-communication--messagerie"
  adr:
    - "docs/adr/0131-le-copilote-du-fil-propose-au-personnel-et-n-envoie-rien.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-261--copilote-du-fil-et-services-dia"
tags: [front, messagerie, copilote, temps-reel, pistes, adr-0131]
---

## Objectif utilisateur

L'agent qui demande un brouillon le reçoit, ou apprend qu'il ne viendra pas.

## Contexte

Réf : **P261.03** du fichier de pistes.

L'état n'était relu à intervalle que pour un résumé ou une question. Si le signal d'un brouillon se perdait, la phrase
d'attente restait. Elle restait aussi quand le job n'avait rien pu faire et que l'état revenait à `aucun`.

## Contraintes strictes (métier)

- Jamais d'échec affiché avant la réponse à la demande.
- Aucun texte neuf.

## Delta à produire

- [x] L'état est relu tant qu'une sorte quelconque est en cours.
- [x] Un état sans rien de neuf, lu après la réponse à la demande, affiche l'échec existant.
- [x] Tests dans `BrouillonDuComposeur.test.tsx` et `ChatView.copilote-brouillon.tck-2978.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Brouillon en cours sans signal : l'état est relu, le brouillon arrive, puis les relectures s'arrêtent.
- [x] AC2 — Promesses en cours sans signal : l'état est relu.
- [x] AC3 — `aucun` lu après la réponse affiche l'échec ; lu avant, l'attente continue.

## Hors périmètre

- Une lecture de l'état qui échoue elle-même, réseau coupé par exemple.

## Notes d'implémentation

- Un job qui n'a rien pu faire rend la suggestion d'avant, et non `aucun`, quand il y en avait une. Ce cas prend la même
  fin.
- La marque « en cours » expire à 120 s. Si la file prend plus de retard, l'échec s'affiche, puis le brouillon est livré
  s'il finit par arriver.
- Ablation : chaque condition retirée (relecture de toute sorte, fin sans suite, date de la lecture) fait rougir au
  moins deux tests.
