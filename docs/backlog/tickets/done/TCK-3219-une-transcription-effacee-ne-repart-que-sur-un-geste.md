---
id: TCK-3219
title: "Une transcription effacée à 30 jours ne repart que sur un geste"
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
tags: [back, front, messagerie, copilote, ia, donnees-personnelles, pistes, adr-0131]
---

## Objectif utilisateur

Une transcription effacée le reste tant que personne ne la redemande, et l'agence ne la paie pas deux fois en relisant.

## Contexte

Réf : **P261.08** du fichier de pistes. Après la purge, l'état repassait à `aucune`, que l'écran transcrit d'office.

## Décision du porteur

> la transcription reste effacée à 30 jours ; après la purge, relire le fil ne redemande rien, et une nouvelle transcription ne part que sur un geste de la personne ; test : après la purge, relire ne déclenche aucun appel, le geste en déclenche un (ADR-0131, amendement du 2026-12-23)

## Contrat de données

- `transcription.etat` gagne `effacee`, sans autre clé. La route `POST …/messages/{m}/transcription` ne change pas de forme.

## Contraintes strictes (métier)

- Une note jamais transcrite se transcrit toujours à la première lecture (ADR-0131 § 7).
- Une fonction coupée ou une note sans fichier garde sa phrase : pas de geste qui serait refusé.

## Delta à produire

- [x] `TranscriptionsDuFil::etats()` rend `effacee` quand la dernière transcription de la note a été vidée.
- [x] `MessageTranscriptionController` sert la demande depuis cet état.
- [x] Sous la note : « Transcription effacée » et « Transcrire à nouveau ».
- [x] Tests : `TranscriptionDuFilTest`, `copilote.tck-2977.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Après la purge, relire le fil : état `effacee`, aucun appel.
- [x] AC2 — « Transcrire à nouveau » : un appel, et la transcription revient.
- [x] AC3 — Une demande refusée se dit à l'écran, et le geste reste offert.

## Hors périmètre

- La durée de conservation, et l'affectation du rôle `transcription`.

## Notes d'implémentation

- Hypothèse : les deux phrases et le bouton sont neufs, la décision demandant un geste sans en donner le texte. Le wolof
  reprend le français.
- L'état se lit sur la ligne que la purge vide et garde : ni migration, ni requête de plus.
- Un onglet ouvert avant le déploiement ne connaît pas `effacee` : il affiche « La transcription a échoué » et ne demande rien.
- La garde « une fois par session » rendait vert un premier test de l'AC1 à l'écran. Il part désormais d'une note jamais
  demandée.
- Ablation : sans `effacee` dans la route, un rouge ; demande d'office remise à l'écran, un rouge ; bouton sans effet, deux
  rouges.
