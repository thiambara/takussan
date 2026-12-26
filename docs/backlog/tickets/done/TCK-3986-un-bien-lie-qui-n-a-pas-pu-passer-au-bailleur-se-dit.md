---
id: TCK-3986
title: "Un bien lié qui n'a pas pu passer au bailleur invité se dit au journal et à qui l'a saisi"
status: done
phase: P1
family: fullstack
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-1000, TCK-3978, TCK-3984]
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#34-ownerprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-342--une-personne-deux-profils-dans-la-même-agence"
tags: [back, front, invitation, biens, bailleur, notifications, pistes]
---

## Objectif utilisateur

Un agent saisit un bien pour un bailleur invité. Si le bien ne peut pas lui passer à l'acceptation, il l'apprend, avec de quoi corriger.

## Contexte

Réf : **P342.04** du fichier de pistes. L'acceptation laissait le bien refusé à l'agence sans avis ni journal. Le bien lié à un invité déjà du personnel passe depuis TCK-3978 et TCK-3984.

## Décision du porteur

> le bien lié à une invitation passe à l'invité qui accepte, même s'il est déjà du personnel (P342.03) ; un bien qui n'a pas pu passer pour un autre motif reste à l'agence, l'écrit au journal du bien avec le motif, et la personne qui l'a saisi en est avertie, à défaut les administrateurs joignables ; l'acceptation n'échoue jamais pour lui ; livrée après P342.03 ou avec elle ; tests : agent invité comme bailleur → le bien lui passe ; lot sous le bien d'un autre bailleur → l'acceptation réussit, le bien reste, un avis et une ligne de journal ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `POST /api/invitations/{token}/accept`, forme inchangée.
- Journal du bien : `owner_transfer_refused` (`agency_id`, `to_user_id`, `via`, `reason` : le code du refus).
- Avis `property.owner_not_transferred` (`property`, `owner`), cible : le bien.

## Contraintes strictes (métier)

- L'acceptation n'échoue jamais pour un bien refusé.
- L'avis ne part ni à un compte fermé, ni à qui a quitté l'agence (`AdminsDeLAgence::membreSinonDestinataires()`).

## Delta à produire

- [x] `PropertyOwnerTransfer::aLAcceptation()` et `resteALAgence()`.
- [x] Code d'avis, textes API et front, famille et libellé d'audit.

## Critères d'acceptation

- [x] AC1 — Agent invité comme bailleur : le bien lié lui passe (`AgentInviteCommeBailleurTest`).
- [x] AC2 — Lot sous le bien d'un autre bailleur : acceptation réussie, bien resté à l'agence, un avis à son auteur, une ligne de journal avec le motif.
- [x] AC3 — Auteur parti : les administrateurs joignables, et eux seuls.
- [x] AC4 — Un refus né sous le verrou du transfert n'annule pas l'acceptation.

## Hors périmètre

- Le texte wolof : `wo` porte le texte français, à relire.

## Notes d'implémentation

- L'auteur se lit sur la ligne `created` du journal : une passation change `user_id`, pas l'auteur.
- L'acceptation rendait 422 quand le transfert refusait sous son verrou, après l'avoir admis : établi par un test, corrigé.
- Un bien passé dans une autre agence est journalisé, sans avis : l'agence de l'invitation ne le lit plus.
- L'avis part sous `rescue()` après le commit. Conséquence à connaître : une erreur d'envoi n'apparaît que dans les rapports d'erreurs, jamais dans la réponse.
- Ablation : `resteALAgence()` retirée → 4 rouges ; refus sous verrou non rattrapé → 1 ; auteur lu sur `user_id` → 1.
