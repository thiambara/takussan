---
id: TCK-3165
title: "L'assistant respecte sa coupure, retient l'avis donné et refuse une seconde question"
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
tags: [back, front, messagerie, copilote, ia, pistes, adr-0131]
---

## Objectif utilisateur

L'agence qui coupe l'assistant est obéie aussitôt, et l'agent ne perd ni sa question ni son avis.

## Contexte

Réf : **P261.11** du fichier de pistes.

## Décision du porteur

> (1) le job relit le réglage de l'agence avant l'appel et ne transmet rien si l'assistant est coupé ; (2) la décision « corrigée » ne compare et n'accepte que les clés utiles de chaque sorte, avec une taille bornée ; (3) l'état rend la décision déjà prise, et l'écran ne repropose pas l'avis ; (4) une question posée pendant qu'une autre est en cours est refusée en 409 avec un code propre, et l'écran garde le texte saisi et dit « Une question est déjà en cours. » (« A question is already in progress. ») ; reste : V3, masquer les liens envoyés au fournisseur ou corriger le prompt, au porteur

## Contraintes strictes (métier)

- Une suggestion d'un autre reste introuvable (404), quel que soit le corps envoyé.
- L'interrupteur de la console reste jugé et journalisé par la passerelle.

## Delta à produire

- [x] `DemanderAuCopilote` relit la coupure avant de lire le fil.
- [x] `DeciderUneSuggestionRequest` n'accepte que les champs de la sorte, bornés ; le différentiel ne porte qu'eux.
- [x] L'état rend `decision` ; l'écran ne repropose pas l'avis.
- [x] `409 copilote.question_en_cours`, et sa phrase à l'écran, la saisie gardée.
- [x] Tests : `CopiloteBrouillonQuestionTest`, `CopiloteDecisionTest`, `DemanderAuFil.test.tsx`,
      `CeQueVousAvezManque.test.tsx`, `ChatView.copilote-brouillon.tck-2978.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Assistant coupé entre la demande et le job : aucun appel au modèle.
- [x] AC2 — Brouillon retouché : le différentiel ne porte que `texte`. Clé inconnue ou texte de plus de 5 000 caractères : 422.
- [x] AC3 — Promesse corrigée : seuls les champs changés sont comptés, l'échéance se compare à l'instant près.
- [x] AC4 — Avis déjà donné : « Merci pour votre avis » après un rechargement.
- [x] AC5 — Seconde question : 409, la phrase s'affiche, le texte saisi reste.

## Reste à faire

> V3, masquer les liens envoyés au fournisseur ou corriger le prompt, au porteur

## Hors périmètre

- La relecture du réglage par le job de transcription, que le porteur n'a pas tranchée.

## Notes d'implémentation

- Un résumé et une réponse ne se corrigent pas (ADR-0131 § 5) : `edited` y rend désormais 422. Aucun écran ne l'envoyait.
- La suggestion se résout dans le FormRequest, parce que les règles dépendent de sa sorte : le 404 passe donc avant le 422.
- L'écran n'envoie plus `source_message_id` dans `final`. Un onglet ouvert avant le déploiement qui note un engagement
  corrigé reçoit un 422 sur la décision ; l'engagement, lui, est créé.
- La phrase du refus s'efface quand un état lu après le refus montre l'autre question finie.
- Ablation : chaque point retiré seul fait rougir ses tests (deux pour la coupure, deux pour le différentiel, deux pour les
  clés fermées, un pour la décision dans l'état, un pour le 409 ; à l'écran, trois et deux).
