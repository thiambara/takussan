---
id: TCK-3579
title: "Un formulaire relu pendant la saisie dit qu'un champ touché a changé ailleurs, et propose de reprendre la valeur"
status: done
phase: P1
family: applicatif
estimate: M
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3567, TCK-3569]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-303--formulaires-recopiés-dune-lecture-quand-cette-lecture-se-relit-avec-succès-pendant-la-saisie"
tags: [front, formulaires, saisie, pistes]
---

## Objectif utilisateur

La personne qui modifie un champ qu'un collègue vient de changer le sait avant d'enregistrer, et peut reprendre la valeur du collègue.

## Contexte

Réf : **P303.09** du fichier de pistes. Chaque formulaire réglait à sa façon ce qu'il faisait d'une version relue ; P303.01 (TCK-3567), P303.02 (TCK-3569) et la page d'agence avaient chacun leur règle.

## Décision du porteur

> validé — une brique commune (valeur de départ, saisie, version relue) : un champ non touché suit la version relue sans message ; un champ touché garde la saisie, et si la valeur enregistrée a changé entre-temps, une ligne sous le champ le dit, avec cette valeur et un geste « Reprendre cette valeur » ; « Enregistrer » n'est jamais bloqué ; la brique naît avec P303.01 et P303.02, et la page d'agence la prend à la place de sa règle propre ; les écrans qui portent un prix, un tarif ou un droit (P303.03, P303.04, P303.10) ne la prennent qu'une fois validés par le porteur ; test commun : chaque formulaire qui la prend, relu avec une valeur changée → aucune modification annoncée ; champ touché changé ailleurs → la ligne, et le geste reprend la valeur ; relecture identique → rien ; textes en fr et en, le wolof portant le texte français

## Direction UX / Artistique

Une ligne discrète sous le champ, un geste en texte. Elle informe, elle ne barre rien.

## Delta à produire

- [x] Une brique commune : valeur de départ, saisie, version relue.
- [x] Les réglages de la plateforme, l'éditeur de rôle et la page d'agence la prennent ; la règle propre de l'agence est retirée.
- [x] Un test commun, qui recense les formulaires preneurs.

## Critères d'acceptation

Pour chacun des trois formulaires :

- [x] AC1 — Relu avec une valeur changée, champ non touché : il suit, aucune modification annoncée, aucun message.
- [x] AC2 — Champ touché et changé ailleurs : la saisie reste, la ligne dit la valeur enregistrée, « Reprendre cette valeur » la reprend, « Enregistrer » reste offert.
- [x] AC3 — Relecture identique : la saisie reste, rien ne se dit.
- [x] AC4 — La valeur enregistrée devient celle de la saisie (la personne vient de l'enregistrer) : rien à dire.
- [x] AC5 — Un formulaire qui prend la brique sans être dans le test commun le fait rougir.

## Hors périmètre

- Les écrans qui portent un prix, un tarif ou un droit (P303.03, P303.04, P303.10), qui attendent le porteur.
- L'envoi : une saisie enregistrée remplace toujours la valeur du collègue ; elle le fait maintenant en le sachant.
- Les réglages de bail et le texte d'un lieu (reste de P303.05).

## Notes d'implémentation

- Le départ d'un champ est la valeur d'avant la PREMIÈRE relecture : si la valeur enregistrée y revient, la ligne disparaît.
- Un champ égal à la nouvelle lecture n'est plus gardé. Sans cela, la première frappe après un enregistrement accuserait un collègue du changement fait par la personne.
- Un interrupteur n'a pas de ligne : touché, il ne peut changer ailleurs que pour la valeur même de la saisie.
- Le wolof porte le texte français (pause du 2026-10-16).
- Ablations : sans la comparaison à la nouvelle lecture, AC4 rouge sur les trois formulaires ; sans celle à l'ancienne, AC1 rouge ; départ pris à la dernière lecture, 1 rouge ; « Annuler » ou changement de rôle sans oubli des départs, 1 rouge chacun.
- Le cas unitaire de `rebaserLaSaisie` est retiré avec elle : AC1 et AC2 rougissent sur la fiche d'agence quand la règle est mutée.
