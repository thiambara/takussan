---
id: TCK-3745
title: "Un état des lieux à signer se dit par cloche et e-mail"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#19-état-des-lieux--inventaires"
  adr:
    - "docs/adr/0098-le-locataire-signe-l-etat-des-lieux-sur-place-par-code-sms.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-321--gestes-que-seul-un-événement-du-fil-annonce"
tags: [back, front, inventory, notifications, pistes]
---

## Objectif utilisateur

Une partie dont la signature manque l'apprend sans ouvrir la messagerie.

## Contexte

Réf : **P321.03** du fichier de pistes. La soumission et la première signature n'écrivaient que dans le fil ; le bail, lui, prévient les parties aux deux moments.

## Décision du porteur

> un avis « état des lieux à signer » par cloche et e-mail, sans SMS, à la soumission, à chaque partie que `doitEncoreSigner` retient, sauf à l'auteur du geste ; après la première signature, un avis à la seule partie qui doit encore signer, comme pour le bail ; une nouvelle soumission après un retour en brouillon avise de nouveau ; tests : soumission, première signature, dernière signature (aucun avis « à signer »), nouvelle soumission ; textes en fr et en, le wolof portant le texte français

## Contrat de données

- Code d'avis neuf `inventory.signature_requested` (référence du bail, titre du bien ; cible : la fiche de l'état des lieux).
- Aucune route ni colonne neuve.

## Contraintes strictes (métier)

- Seules les parties que `doitEncoreSigner` retient, jamais l'auteur du geste.
- Cloche et e-mail, sans SMS ; le lien de signature par WhatsApp ou SMS ne change pas.
- La dernière signature n'envoie aucun avis « à signer ».

## Delta à produire

- [x] `InventorySignatureService::demanderLesSignatures()`, appelée par `submit` et après une première signature.
- [x] `InventoryService::submit()` reçoit l'auteur du geste.
- [x] Textes `fr`, `en` ; `wo` porte le texte français.
- [x] Tests : `InventoryNoticesTest`.

## Critères d'acceptation

- [x] AC1 — soumis par l'agent : le locataire et le bailleur sont avisés ; soumis par le bailleur : le locataire seul.
- [x] AC2 — après la première signature, l'autre partie seule ; après la dernière, personne.
- [x] AC3 — soumis de nouveau après un retour en brouillon : les deux parties, de nouveau.

## Hors périmètre

- Le lien de signature par WhatsApp ou SMS.

## Notes d'implémentation

- L'envoi attend le COMMIT : la signature par lien d'action court dans la transaction de son appelant.
- `InventorySignatureTest` affirmait qu'aucun avis ne part à la signature du locataire ; il affirme désormais que lui n'en reçoit aucun (son objet : pas de code).
- Ablation : sans les deux filtres (auteur, signature manquante), 3 tests rougissent.
