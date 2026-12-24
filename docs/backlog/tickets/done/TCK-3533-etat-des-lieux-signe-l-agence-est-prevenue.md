---
id: TCK-3533
title: "L'agence est prévenue quand l'état des lieux est signé par tous"
status: done
phase: P1
family: fullstack
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-2913, TCK-2983]
blocks: []
spec_refs:
  features:
    - "docs/features.md#19-état-des-lieux--inventaires"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-297--phrases-qui-promettent-un-avis-ou-son-canal-face-à-ce-que-le-code-envoie"
tags: [api, front, inventory, notifications, pistes]
---

## Objectif utilisateur

L'agent qui a dressé l'état des lieux apprend qu'il est signé ; le signataire ne lit que ce qui est vrai.

## Contexte

Réf : **P297.05** du fichier de pistes. Après une signature par lien, l'écran disait « l'agence est prévenue » alors que personne ne l'était. L'ADR-0098 est déjà amendé (2026-12-24). Critère accordé : V7 et V6.

## Décision du porteur

> à la dernière signature seulement, un avis à l'auteur de l'état des lieux (`conducted_by`), à défaut aux administrateurs actifs de l'agence, par cloche et e-mail, sans SMS ; il n'entre pas dans `pdf_sent_to`, qui reste la trace de l'envoi du PDF aux deux parties ; après une première signature, la phrase devient « Votre signature est enregistrée. » ; « L'état des lieux est signé : l'agence est prévenue » ne se lit qu'à la dernière ; tests : première signature par lien → aucun avis à l'agence, et la phrase neuve ; dernière → un avis à l'auteur, un seul ; auteur parti de l'agence → les administrateurs actifs ; `pdf_sent_to` inchangé ; ADR-0098 amendé

## Hypothèses (mode sans humain)

- L'avis reprend `inventory.signed_pdf_available` et son texte, exact pour l'agence aussi : aucun texte d'avis neuf.
- L'auteur « de l'agence » est un membre actif de son personnel. Un bailleur qui a dressé l'état des lieux n'en est pas : les administrateurs reçoivent l'avis.
- Une partie qui est aussi l'auteur ne reçoit qu'un avis.

## Delta à produire

- [x] `SendSignedInventoryPdf` avise l'auteur, à défaut les administrateurs actifs de l'agence du bail, hors de `pdf_sent_to` et du journal de l'envoi.
- [x] La page du lien d'action choisit sa phrase d'après le `status` rendu après la signature.

## Critères d'acceptation

- [x] Première signature : aucun avis à l'agence, et « Votre signature est enregistrée. »
- [x] Dernière : un avis à l'auteur, un seul, par cloche et e-mail, même tâche rejouée.
- [x] Auteur suspendu dans l'agence : les administrateurs actifs, pas l'auteur.
- [x] `pdf_sent_to` ne contient que les deux parties.

## Notes d'implémentation

- Un `status` absent de la réponse (objet que le compte ne lit pas) donne la phrase courte : elle est vraie dans tous les cas.
- Ablations : sans le jugement d'appartenance, le cas de l'auteur parti rougit seul ; sans le dédoublonnage, celui de l'auteur bailleur.
