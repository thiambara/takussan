---
id: TCK-3447
title: "Exports : l'écran dit quand le fichier ne porte que vos lignes"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-291--rôles-personnalisés-aux-capacités-dépareillées-face-à-léditeur-et-aux-écrans"
tags: [exports, capacites, front, pistes]
---

## Objectif utilisateur

Le membre qui exporte sans la lecture de toute l'agence sait, avant d'ouvrir le fichier, qu'il n'y trouvera que ses lignes.

## Contexte

Réf : **P291.09** du fichier de pistes. L'export suit la règle de lecture ; ni la carte prête ni le formulaire ne le disaient.

**Décision du porteur (déléguée)** : « l'export reste offert et l'écran dit sa portée : au personnel d'une agence qui n'a pas `payouts.create`, la carte prête « reversements » porte, sur sa propre ligne sous la période et sans être coupée, « Vos reversements seulement. », et le formulaire dit la même phrase quand le type « reversements » est choisi ; sans `crm.view_all`, le formulaire dit « Les clients que vous avez ajoutés seulement. » quand le type « clients » est choisi ; ces mentions ne s'affichent qu'une fois les capacités lues ; ni les types offerts, ni le fichier, ni l'API ne changent »

## Contrat de données

- `GET /api/me/capabilities`, déjà lue par la page : aucune route neuve.

## Contraintes strictes (métier)

- Ni les types offerts, ni le fichier, ni l'API ne changent.

## Delta d'implémentation

- [x] Carte prête « reversements » et formulaire : les mentions, en `fr`, `en`, et le texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — Personnel sans `payouts.create` : la mention sur la carte et au formulaire, type « reversements ».
- [x] AC2 — Personnel sans `crm.view_all` : la mention au formulaire, type « clients ».
- [x] AC3 — Avec la capacité, capacités non lues, ou hors personnel d'agence : aucune mention.

## Hors périmètre

- Le verrou d'une agence suspendue (P291.01).

## Notes d'implémentation

- Aucune attente de lecture à écrire : au personnel, un type n'est offert que si sa capacité d'export est lue et tenue, donc les capacités le sont déjà quand la mention se pose. Lecture en cours ou en échec : aucun type, donc aucune mention.
- « Refaire » et « Retélécharger » ne portent pas la mention : la décision ne vise que la carte prête et le formulaire.
- Ablation : mention jamais posée → 3 rouges ; posée quelle que soit la capacité → 3 rouges.
