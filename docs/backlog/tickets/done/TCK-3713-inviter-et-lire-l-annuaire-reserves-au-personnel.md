---
id: TCK-3713
title: "Inviter, relancer, révoquer et lire l'annuaire de l'équipe sont réservés au personnel de l'agence"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#98-agencyadminprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-311--rôle-personnalisé-de-bailleur-ou-de-prestataire-qui-porte-des-capacités-du-personnel"
tags: [backend, permissions, invitations, equipe, pistes]
---

## Objectif utilisateur

Un bailleur ne touche pas aux invitations de l'agence et ne lit pas les coordonnées des autres bailleurs.

## Contexte

Réf : **P311.09** du fichier de pistes. La liste et la fiche d'une invitation exigeaient le personnel, la relance et la révocation la seule capacité `team.invite` ; elle ouvrait aussi `GET /api/users`.

## Décision du porteur

> inviter, relancer et révoquer une invitation, et lire l'annuaire de l'équipe, sont réservés au personnel de l'agence, l'administrateur principal restant excepté ; `team.invite` est rangée sans effet pour un bailleur ; tests : bailleur tenant `team.invite` → 403 sur les quatre gestes ; personnel → inchangé ; spec : ADR-0031 § 2, amendée par la session

## Delta à produire

- [x] `BasePolicy::gereLEquipeDe` : personnel de l'agence, délégation comprise, ou administrateur principal.
- [x] Lue, en plus de `team.invite`, par `InvitationPolicy::invitesAt` et par les trois policies d'invitation (agent, bailleur, prestataire) ; lue aussi par `GET /api/users` et `GET /api/agencies/{a}/team`.
- [x] `CapabilityEffects` : `team.invite` et `team.suspend` sans effet pour un bailleur, `team.invite` pour un prestataire.

## Critères d'acceptation

- [x] Un bailleur qui tient `team.invite` reçoit 403 à l'invitation d'un agent, d'un bailleur et d'un prestataire, à la relance, à la révocation et sur les deux annuaires.
- [x] Un agent qui la tient garde ses gestes ; l'administrateur principal aussi, même s'il n'a qu'un profil de bailleur.
- [x] `ListeEtFicheParityTest` et `GesteEtFicheParityTest` ont un bailleur qui tient `team.invite`.

## Hors périmètre

- L'amendement d'ADR-0031 § 2 : par la session.
- L'écran : un bailleur dont le rôle porte déjà une capacité d'équipe voit encore l'entrée « Équipe », dont la liste lui rend 403. Aucun écran n'attribue ce rôle (TCK-3707), et le front ne distingue pas ce bailleur de celui qui a une délégation d'administrateur, resté du personnel.

## Notes d'implémentation

- Le prédicat ne lit aucun profil actif : `InvitationPolicy::tientLesGestes` juge aussi des tiers, pour choisir les destinataires d'un avis.
- Mettre en pause ou finir la collaboration d'un prestataire suit la même règle que l'y inviter : elle est donc fermée au même bailleur.
- `team.suspend` n'ouvrait au bailleur que l'annuaire : elle devient sans effet ici, avant P311.08.
- Ablations : tout membre admis, 3 rouges ; sans l'administrateur principal, 1.
