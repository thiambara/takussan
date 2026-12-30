---
id: TCK-3715
title: "Le portefeuille de crédits se lit par le personnel, et un prestataire ne gère ni l'équipe ni les rôles"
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
tags: [backend, frontend, permissions, credits, roles, pistes]
---

## Objectif utilisateur

Un bailleur met en avant son bien sans lire les comptes de l'agence ; un prestataire n'agit pas sur l'équipe.

## Contexte

Réf : **P311.10** du fichier de pistes. `boost.spend` ouvrait à un bailleur le solde, les lots et le rapport, que le menu réserve au personnel. Un prestataire au rôle personnalisé lisait et changeait les rôles.

## Décision du porteur

> après P311.03 : la lecture du portefeuille de crédits de l'agence est réservée au personnel, le bailleur gardant la mise en avant de son propre bien ; `team.invite`, `team.assign_role` et `roles.edit_custom` sont sans effet pour un prestataire, dans les policies comme dans le catalogue ; tests : bailleur → 403 sur le portefeuille, mise en avant de son bien acceptée ; prestataire tenant ces capacités → 403 ; spec : ADR-0016 et ADR-0031 § 2, amendée par la session

## Delta à produire

- [x] `CreditLotPolicy::viewAny` exige le personnel ; l'achat d'un boost sur son propre bien ne change pas, sa réponse rend `balance: null` à qui ne lit pas le portefeuille.
- [x] Le dialogue d'achat ne prend plus ce 403 pour une panne : il ne montre pas de solde, et le serveur juge à l'achat.
- [x] `AgencyRolePolicy` : `team.assign_role` et `roles.edit_custom` ne valent que pour un membre de l'agence (personnel ou bailleur). `team.invite` est fermée au prestataire par TCK-3713.
- [x] `CapabilityEffects` : `team.assign_role`, `roles.edit_custom` et `boost.spend` sans effet pour un prestataire.

## Critères d'acceptation

- [x] Bailleur qui tient `boost.spend` : 403 sur les sept lectures du portefeuille, 201 à la mise en avant de son bien.
- [x] Prestataire qui tient les trois capacités : 403 sur l'invitation, les rôles et leurs affectations.
- [x] Un agent qui tient `boost.spend` lit toujours le solde.

## Hors périmètre

- Les amendements d'ADR-0016 et d'ADR-0031 § 2 : par la session.
- `roles.create_custom` et `roles.delete_custom` tenues par un prestataire : la décision ne les nomme pas, elles agissent encore. Aucun écran ni aucune route n'attribue un tel rôle.

## Notes d'implémentation

- Acheter une place de l'agence dans l'annuaire (`credits/spotlights`) passe par la lecture du portefeuille : ce geste se ferme donc aussi au bailleur, qui ne garde que son propre bien.
- Un refus `credits.insufficient` dit encore au bailleur ce qui manque, et le solde avec : sans cela, il ne saurait pas pourquoi l'achat échoue.
- Ablations : API, 3 rouges ; dialogue, 2.
