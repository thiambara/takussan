---
id: TCK-3593
title: "La fiche d'intervention dit qui l'agence a invité pour elle, et le courriel d'acceptation nomme l'intervention"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#48-invitation-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-305--linvité-qui-accepte-puis-quitte-son-assistant-dentrée-avant-la-fin"
tags: [maintenance, prestataire, invitations, notifications]
---

## Objectif utilisateur

L'agence qui a invité un prestataire pour une intervention lit sur la fiche s'il a rejoint et s'il a répondu, au lieu de voir une demande « à dispatcher » sans trace de l'invitation.

## Contexte

Réf : **P305.05** du fichier de pistes. L'invitation portait l'intervention (`metadata.from_maintenance_request_id`), et ni la fiche ni le courriel d'acceptation ne la lisaient.

## Décision du porteur

dans le bloc « Prestataire et créneau » de la fiche, une ligne par invitation de cette agence jointe à l'intervention, tant que celle-ci est libre et le lien non consommé : « Demba Sow · invitation envoyée le … » puis « Demba Sow · a rejoint, n'a pas encore répondu », avec « réponse attendue avant le … » quand l'agence a réglé un délai (échéance toujours indicative, ADR-0122 § 6) ; l'agence reste libre d'envoyer l'intervention à qui elle veut ; le courriel d'acceptation nomme l'intervention par son titre et sa référence quand il y en a une ; servi seulement à qui gère l'intervention dans l'agence qui a invité, jamais au locataire, au bailleur ni à un autre prestataire ; tests : les deux états, invitation d'une autre agence absente, lien consommé → plus de ligne, clé absente pour le locataire ; textes en fr et en, le wolof portant le texte français

## Hypothèses (mode sans humain)

- « Libre » : non assignée et non commencée (`open`, `acknowledged`), les états où la fin d'assistant assigne encore ; au-delà, l'invité ne peut plus la prendre et la ligne promettrait une réponse impossible.
- L'échéance s'affiche dans les deux états : elle court depuis l'envoi.
- « Qui gère l'intervention » : la règle de « Relancer le bailleur » (`remindOwner`), personnel de l'agence du bien avec `maintenance.assign`.

## Delta à produire

- [x] `invited_providers` au détail d'une demande : nom, état (`sent`, `accepted`), date d'envoi, échéance indicative ; clé absente pour le locataire, le bailleur et tout prestataire (policy `viewInvitedProviders`).
- [x] Une ligne par invité dans « Prestataire et créneau ».
- [x] Le courriel d'acceptation nomme l'intervention par son titre et sa référence, si elle est de l'agence qui invite.

## Critères d'acceptation

- [x] Invitation envoyée puis acceptée : les deux états, avec l'échéance quand l'agence a réglé un délai.
- [x] Lien consommé, intervention prise, annulée, invitation révoquée ou échue : aucune ligne.
- [x] Invitation d'une autre agence ou d'une autre intervention : absente.
- [x] Locataire, bailleur, prestataire assigné, agent sans `maintenance.assign` : clé absente.
- [x] Courriel : titre et référence ; rien pour une autre agence ou sans intervention.

## Hors périmètre

- Aucun effet à l'échéance (ADR-0122 § 6).
- Le journal de l'intervention ne trace pas l'invitation.

## Notes d'implémentation

- Ablation : sans la policy, sans le filtre du lien consommé, puis sans celui de l'agence, un test rougit à chaque fois.
- Le nom affiché est celui du compte seulement après l'acceptation : avant, montrer le compte dirait à l'agence que l'adresse en a un (P242.03).
- Le wolof des textes neufs, écran et courriel, porte le texte français.
