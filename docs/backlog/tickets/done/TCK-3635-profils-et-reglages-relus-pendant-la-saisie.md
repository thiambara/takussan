---
id: TCK-3635
title: "Le profil d'un prestataire, l'annuaire d'un agent et le rôle d'un membre suivent une version changée ailleurs ; la chaîne d'un modèle et la portée d'une fonction la disent"
status: done
phase: P2
family: bug
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3579]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-303--formulaires-recopiés-dune-lecture-quand-cette-lecture-se-relit-avec-succès-pendant-la-saisie"
tags: [front, profil, super-admin, saisie, pistes]
---

## Objectif utilisateur

Qui règle son profil, un rôle, une chaîne de modèles ou une fonction n'efface pas sans le savoir ce qu'un autre appareil ou un collègue vient d'enregistrer.

## Contexte

Réf : **P303.10** du fichier de pistes. Les trois premiers écrans recopiaient leur lecture au montage, puis annonçaient comme modifié ce qui avait changé ailleurs. L'annuaire envoyait toujours langues et quartiers ensemble. Les deux dialogues de la console s'envoient entiers et partaient d'une liste qui a pu vieillir.

## Décision du porteur

> validé — prestataire (tarifs compris), annuaire d'un agent (langues et quartiers séparément) et type de profil d'un membre : un champ non touché suit la version relue, un champ touché garde la saisie avec la ligne « Reprendre cette valeur » de P303.09, et seules les clés modifiées partent ; chaîne de modèles IA et portée d'une fonction : relire à l'ouverture et, si la version a changé sous le dialogue, le dire et proposer de repartir de la version relue avant d'envoyer ; tests : un par écran ; texte français en `wo`

## Delta à produire

- [x] Les trois formulaires prennent `useSaisieRelue` et entrent dans le test commun de TCK-3579.
- [x] Les deux dialogues relisent leur liste à l'ouverture et affichent `<VersionChangeeAilleurs>`.
- [x] Deux textes neufs, `common.relecture.versionChangee` et `.repartir` (français en `wo`).

## Critères d'acceptation

- [x] AC1 — Un tarif changé ailleurs : le tarif non touché suit et ne repart pas ; le tarif touché garde la saisie, avec la ligne.
- [x] AC2 — Langues seules modifiées : les quartiers ne partent pas, et inversement.
- [x] AC3 — Rôle changé par un autre administrateur : il devient le rôle en place.
- [x] AC4 — Chaîne ou portée changée sous le dialogue : l'écran dit la nouvelle version et le geste en repart.
- [x] AC5 — Relue identique : rien ne se dit.

## Hors périmètre

- Bloquer l'envoi quand la version a changé : comme en P303.09, l'écran informe et propose.

## Notes d'implémentation

- Les deux tarifs partaient ensemble. Ils sont maintenant deux clés, donc deux modifications dans le compte du pied.
- Un rôle qu'on vient d'enregistrer reste « en place » jusqu'à la relecture de la ligne, sinon l'écran reproposerait l'ancien.
- La portée se compare sur ce que « Régler… » écrit : une bascule de session ou une agence renommée n'est pas une autre version. Le récapitulatif porte aussi l'avertissement.
- Anciens écrans remis sous les tests neufs : 19 rouges.
