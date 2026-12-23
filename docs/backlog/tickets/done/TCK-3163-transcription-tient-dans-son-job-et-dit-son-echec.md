---
id: TCK-3163
title: "La transcription tient dans son job, et une note sans fichier dit son échec"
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
tags: [back, messagerie, copilote, ia, pistes, adr-0131]
---

## Objectif utilisateur

L'agent qui ouvre une note vocale lit sa transcription, ou apprend qu'elle a échoué.

## Contexte

Réf : **P261.09** du fichier de pistes.

Chaque maillon du rôle `transcription` avait 30 s, la console en accepte cinq, et le job est tué à 80 s. Une note sans
fichier, ou trop lourde, rendait `202` à chaque demande sans que rien ne parte ni ne se dise.

## Contraintes strictes (métier)

- Le job finit avant son `$timeout`, quelle que soit la chaîne acceptée par la console (ADR-0131 § 3).
- Sans texte neuf ni appel au fournisseur pour une note sans fichier.

## Delta à produire

- [x] `AiGateway::transcribe()` partage le budget d'appel du job entre les maillons, comme `FilResume::timeout()`.
- [x] `TranscriptionsDuFil::etats()` rend `indisponible` / `copilote.echec` sans fichier transcriptible.
- [x] La route rend cet état en `200`, sans déposer de job.
- [x] Tests dans `AiGatewayTranscriptionTest` et `TranscriptionDuFilTest`.

## Critères d'acceptation

- [x] AC1 — De un à cinq maillons muets, la somme des délais et des attentes reste sous 80 s.
- [x] AC2 — Note sans fichier, ou de plus de 2 Mo : `indisponible`, ni job ni ligne `ai_calls`, même redemandée.
- [x] AC3 — Une note déjà transcrite garde son texte sans son fichier.
- [x] AC4 — Le nombre de requêtes d'une page de messages ne dépend pas du nombre de notes.

## Hors périmètre

- La conservation d'une transcription au-delà de 30 jours (P261.08).

## Notes d'implémentation

- Avec cinq maillons, chacun n'a plus que 5 s, le plancher des usages de texte : une chaîne courte transcrit mieux.
- L'état lit les fichiers de la page en une requête de plus.
- Ablation : sans le partage du délai, sans l'état ou sans le refus de la route, un test rougit à chaque fois.
