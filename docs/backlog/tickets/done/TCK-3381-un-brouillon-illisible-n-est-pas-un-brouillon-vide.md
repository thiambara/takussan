---
id: TCK-3381
title: "Un brouillon d'assistant illisible n'est plus pris pour vide, ni écrasé"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-285--écritures-dont-le-corps-dépend-dune-lecture-en-échec"
tags: [front, brouillon, resilience, saisie, pistes]
---

## Objectif utilisateur

La personne qui rouvre un assistant pendant une panne retrouve sa saisie après « Réessayer », au lieu de la perdre à la
première frappe.

## Contexte

Réf : **P285.01**. `useWizardDraft` rendait la lecture en 500 comme un brouillon absent (`draft: null`, `isLoading` faux).
Les écrans s'ouvraient vierges, et l'enregistrement automatique, qui remplace le brouillon entier, effaçait celui du
serveur. TCK-250 promet la reprise de la saisie.

## Contrat de données

Aucun changement d'API.

## Contraintes strictes (métier)

- Rien ne s'écrit tant que la lecture n'a rendu ni brouillon ni 404.
- L'échec se dit avec les textes communs (`common.status.error`, « Réessayer ») : aucun texte neuf.

## Delta à produire

- [x] `useWizardDraft` rend `lectureEnEchec` et `relire`, et retient `save()` tant que le brouillon n'est pas lu.
- [x] Assistants d'accueil, passage en agence, dépôt d'un bien : l'échec remplace le formulaire vierge.
- [x] Création d'un bail : de même ; une saisie faite avant l'échec reste à l'écran.
- [x] Tests du crochet et de chaque écran, avec le vrai crochet.

## Critères d'acceptation

- [x] AC1 — Lecture en 500 puis saisie : aucun `PUT`, et `flush()` ne dit pas « rien à écrire ».
- [x] AC2 — « Réessayer » rend le brouillon entier, sur les quatre écrans et pour les zones de l'agent invité.
- [x] AC3 — Lecture en 404 : l'enregistrement marche comme avant.
- [x] AC4 — Bail créé alors que le brouillon n'a pas été lu : ce brouillon n'est pas effacé.

## Hors périmètre

- Une saisie faite avant que le brouillon du bail ne soit lu l'emporte sur lui (TCK-2912, AC6). La règle vaut aussi après
  « Réessayer » : elle n'est pas changée ici.
- Une lecture refusée (403) dit le refus, sans « Réessayer » (TCK-2814).

## Notes d'implémentation

- Onze suites du bail ne simulaient pas la lecture du brouillon : elle y échouait en silence, faute de réseau. Elles
  prennent la doublure `src/test/doublure-sans-brouillon.ts`.
- Au dépôt d'un bien, l'écran d'échec porte sa flèche de retour : la barre de la console n'existe pas sur cette route.
- Ablation, garde par garde : `save()` retenu, 1 rouge ; `flush()`, 1 ; assistants d'accueil, 2 ; passage en agence, 1 ;
  dépôt d'un bien, 1 ; bail (écran d'échec, saisie gardée, brouillon non effacé), 1 chacun.
- `CreateLeaseForm.brouillon-et-apercu` (AC6) rougissait sur machine chargée, avant ce ticket déjà : plus de 800 ms entre
  l'effacement et la frappe, et une première écriture part sans loyer. Le test attend maintenant celle de la saisie finie.
