---
id: TCK-3984
title: "Les biens saisis par un agent qui devient bailleur restent à l'agence"
status: done
phase: P1
family: back
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-1000, TCK-3982]
blocks: [TCK-3986]
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#34-ownerprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-342--une-personne-deux-profils-dans-la-même-agence"
tags: [back, invitation, biens, bailleur, pistes]
---

## Objectif utilisateur

L'administrateur invite un de ses agents comme bailleur sans lui donner, au passage, tous les biens que cet agent avait saisis pour l'agence.

## Contexte

Réf : **P342.02** du fichier de pistes. L'acceptation active un profil de bailleur, et ce profil suffisait à faire de son titulaire le bailleur de tous ses biens. ADR-0036, amendement du 2026-12-26, point 4.

## Décision du porteur

> à l'acceptation d'une invitation de bailleur par un membre du personnel, les biens de l'agence dont il est déjà titulaire reçoivent la marque « gardé par l'agence » de P342.01, et leurs baux avec eux, dans la même transaction et sous verrou, avec une ligne au journal ; sauf les biens liés à cette invitation, qui passent à lui (P342.04) ; aucun loyer déjà reversé n'est repris ; livrée après P342.01 ou avec elle ; amendement d'ADR-0036 ; tests : agent à deux biens saisis invité puis bailleur → aucun dans son portefeuille de bailleur, transfert 200, comptés à son départ ; bien lié à l'invitation → à lui

## Contrat de données

- `POST /api/invitations/{token}/accept`, forme inchangée. `held_by_agency` de TCK-3982, sur les biens et les baux.
- Journal du bien : évènement `kept_by_agency` (`agency_id`, `user_id`, `via`, `lease_ids`).

## Contraintes strictes (métier)

- Même transaction que l'acceptation, biens puis baux verrouillés avant `users`, par identifiant croissant.
- Une agence `individual` n'est pas concernée : l'hôte y est bailleur.

## Delta à produire

- [x] `PropertyOwnerTransfer::aLAcceptation()` et `garder()`.
- [x] Verrous en tête, dans `InvitationService`.

## Critères d'acceptation

- [x] AC1 — Agent à deux biens saisis, invité puis bailleur : aucun dans son portefeuille de bailleur, transfert 200, comptés à son départ, une ligne de journal par bien.
- [x] AC2 — Bien lié à l'invitation : à lui, qu'il l'ait saisi lui-même ou non.
- [x] AC3 — Un loyer déjà reversé n'est pas repris.

## Hors périmètre

- Le bien lié qui ne peut pas passer (P342.04, TCK-3986).

## Notes d'implémentation

- La marque se pose AVANT le transfert des biens liés : sinon le bien lié que l'agent a saisi lui-même passe pour « déjà à un bailleur » et son transfert est refusé.
- Un agent suspendu compte aussi comme membre du personnel : ses biens ont été saisis pour l'agence.
- Ablation : marque non posée → 4 rouges.
- `AuditFamiliesTest` : l’évènement `kept_by_agency` est rangé dans les comptes, avec son libellé au journal d’audit.
