---
id: TCK-4036
title: "Pendant l'envoi des photos, la demande est dite envoyée et quitter la page avertit"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-350--gestes-faits-de-plusieurs-requêtes-coupés-au-milieu"
tags: [front, maintenance, photos, pistes]
---

## Objectif utilisateur

Le demandeur sait que sa demande est partie, et n'interrompt pas l'envoi de ses photos sans le savoir.

## Contexte

Réf : **P350.05** du fichier de pistes. La demande part avant la première photo, mais l'écran ne disait que « Envoi… », et fermer la page n'avertissait pas : la refaire l'ouvrait deux fois.

## Décision du porteur (déléguée)

> sur les deux formulaires de demande d'intervention (locataire et agence), une fois la demande créée, le bouton d'envoi dit « Demande envoyée, photo 2 sur 3 » à la place du libellé d'envoi actuel, le rang étant celui de la photo en cours ; tant que l'envoi est en cours, demande puis photos, le navigateur avertit avant de recharger ou de fermer la page (`useAvertissementDepart`, déjà en service) ; sans photo, le libellé ne change pas ; après la dernière photo, ou après un échec, plus d'avertissement ; textes en `fr` et `en`, texte français en `wo` ; tests, sur les deux formulaires : page quittée pendant la deuxième photo → `beforeunload` retenu et libellé affiché ; envoi fini ou demande refusée → non retenu ; reste : le rappel, à l'ouverture du formulaire, d'une demande récente de la même personne sur ce logement

## Contraintes strictes (métier)

- Sans photo, le libellé ne change pas.
- Après la dernière photo ou un échec, plus d'avertissement.

## Delta à produire

- [x] `usePhotosDeLaDemande` rend le libellé « Demande envoyée, photo 2 sur 3 » (`maintenance.form.photos_envoi`, `fr`, `en`, texte français en `wo`).
- [x] `useAvertissementDepart` sur les deux formulaires, de la demande à la dernière photo.

## Critères d'acceptation

- [x] AC1 — Pendant la deuxième photo → `beforeunload` retenu et libellé affiché, sur les deux formulaires.
- [x] AC2 — Envoi fini, ou demande refusée → non retenu.
- [x] AC3 — Demande seule en vol → retenu, libellé inchangé.

## Reste à faire

- le rappel, à l'ouverture du formulaire, d'une demande récente de la même personne sur ce logement

## Hors périmètre

- L'ajout des photos manquantes depuis la fiche (reste de P222.01, au porteur).

## Notes d'implémentation

- Côté locataire, l'avertissement ne suit pas `enCours`, qui reste vrai jusqu'à la page d'arrivée.
- Ablation : quatre lignes retirées une à une, au moins un rouge chacune.
