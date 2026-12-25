---
id: TCK-3733
title: "Un second facteur à refaire ne ferme plus le site public"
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
    - "docs/features.md#21-authentification--comptes"
  adr:
    - "docs/adr/0033-le-telephone-verifie-est-un-identifiant-de-connexion.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-317--droits-rendus-par-lapi-face-aux-refus-posés-avant-la-policy"
tags: [back, auth, two-factor, public, pistes]
---

## Objectif utilisateur

Une personne dont le support a réinitialisé le second facteur lit les annonces comme n'importe quel visiteur, en attendant de le refaire.

## Contexte

Réf : **P317.04** du fichier de pistes. Le compte marqué `force_2fa_reconfigure` était refusé sur toute route hors `api/auth`, annonces comprises (TCK-589, point 7). La règle est écrite à l'ADR-0033, amendement du 2026-12-25 (« à qui et où le second facteur s'impose »), point 3.

## Décision du porteur

> un compte dont le second facteur est à refaire passe pour les seules lectures (GET) de `api/public/*` et pour l'état de la maintenance ; toute écriture reste refusée ; tests : GET public → 200 ; POST public et lecture privée → refus inchangé ; spec : ADR-0033 § 8, amendée par la session

## Delta à produire

- [x] `RequireTwoFactor` laisse passer à ce compte les lectures de `api/public/*` et `api/maintenance/status`.
- [x] Test dans `ForceTwoFactorReconfigureTest`.

## Critères d'acceptation

- [x] AC1 — Compte marqué : villes, fiche d'un bien publié, équipements et état de la maintenance rendent 200.
- [x] AC2 — Demander une visite ou compter une vue par `api/public` : 403 `two_factor_required`.
- [x] AC3 — Les lectures privées : 403 `two_factor_required`, inchangé.

## Hors périmètre

- Mener à l'enrôlement depuis une demande faite sur le site public : la décision ne le retient pas.

## Notes d'implémentation

- `HEAD` passe comme `GET`.
- Ablations : lecture non exigée, 1 rouge ; tout `api/*` ouvert en lecture, 2 rouges.
