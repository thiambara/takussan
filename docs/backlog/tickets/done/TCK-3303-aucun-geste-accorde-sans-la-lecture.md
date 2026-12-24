---
id: TCK-3303
title: "Un test refuse tout geste de policy accordé à qui la fiche est refusée"
status: done
phase: P2
family: technique
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-3006, TCK-3016]
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  models:
    - "docs/models-spec.md#règle-5--profil--rôle"
  adr:
    - "docs/adr/0138-qui-peut-lire-s-ecrit-une-fois-pour-la-liste-et-la-fiche.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-273--écrire-sans-pouvoir-lire--gestes-plus-larges-que-view"
tags: [api, autorisation, tests, pistes]
---

## Objectif utilisateur

Personne n'agit sur un objet que l'application refuse de lui montrer, et un écart neuf se voit avant d'être livré.

## Contexte

Réf : **P273.07** du fichier de pistes. ADR-0138 garde l'accord entre la liste et la fiche ; rien ne
comparait la fiche aux gestes, et le décor partagé n'avait aucun rôle personnalisé.

## Contraintes strictes (métier)

- Aucune policy ne change : les écarts connus se déclarent, avec leur Réf ou la règle écrite qui les veut.
- Une exception qui ne sert plus rougit.

## Delta à produire

- [x] `GesteEtFicheParityTest` : gestes relevés par réflexion dans `app/Policies`, jugés pour chaque modèle et chaque acteur.
- [x] Un admin privé de la seule capacité qui ouvre la lecture du modèle jugé, et un admin de A dont l'espace ouvert est B.
- [x] `ActeursDeLecture` : le profil actif s'installe par compte, au lieu du seul compte à deux agences.

## Critères d'acceptation

- [x] AC1 — Un geste accordé sans la lecture, et non déclaré, rougit en nommant le geste, l'acteur et la ligne.
- [x] AC2 — Une exception devenue inutile rougit.
- [x] AC3 — Un modèle jugé par une policy, ni décoré ni écarté avec sa raison, rougit.
- [x] AC4 — Un geste que le décor n'accorde à personne rougit, sauf ceux de la console.

## Hors périmètre

- Corriger les écarts déclarés : P273.01, P273.04, P273.05, P273.06 et P273.08 attendent le porteur.
- Ce qu'un contrôleur refuse ou accorde en plus de la policy.

## Notes d'implémentation

- Ablations, une par une : `InventoryPolicy::dispute` rendue à `landlord_id` (P273.03) → rouge ; `payouts.create`
  retiré de `PayoutPolicy::approve` (TCK-3209) → rouge ; lecture exigée dans `PropertyContactLeadPolicy::assign`
  (le correctif de P273.01) → rouge, l'exception ne sert plus ; `Review` retiré des modèles écartés → rouge.
- Un décor qui croise tous les comptes et toutes les agences durait 448 s. Celui-ci ne garde que les titres
  d'auteur que les règles distinguent.
- Sans profil actif installé pour chaque compte, les gestes qui lisent `activeProfile()` seraient refusés à
  tous, et le test ne les éprouverait pas : c'est AC4 qui l'interdit.
- Écart sans Réf relevé ici et déclaré : `GuarantorPolicy::viewSensitive`, sur une caution sans agence, retombe
  sur l'agence de son auteur ; la fiche, elle, est refusée à l'admin de cette agence.
