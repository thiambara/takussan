---
id: TCK-3302
title: "Avant de publier, l'agent lit que son numéro figure aussi sur sa fiche publique"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-278--ce-que-les-écrans-promettent-dun-numéro-de-téléphone"
tags: [front, i18n, contact, pistes]
---

## Objectif utilisateur

Un agent qui publie sait où son numéro paraît, sans promesse que sa fiche publique dément.

## Contexte

Réf : **P278.01** du fichier de pistes, `validé (délégué)` le 2026-12-23. Critère accordé : V7. La fiche publique d'un agent porte son numéro principal vérifié (choix de TCK-441), et le bloc de publication disait « révélé qu'à leur demande ».

## Décision du porteur (déléguée)

> dire vrai à l'agent, sans toucher à sa fiche ni à l'API : quand la personne est « agent » au sens de sa fiche publique (`PublicProfileFacts::rolesPublics()` : profil d'agent actif, ou administrateur d'une agence `standard`), le bloc « Vos coordonnées pour les intéressés » (`CoordonneesPublication` et `CoordonneesDeLAssistant`) dit « Les visiteurs vous joindront à ce numéro. Il figure aussi sur votre fiche publique. », et, à plusieurs numéros, « Les visiteurs vous joindront à ces numéros. Votre numéro principal figure aussi sur votre fiche publique. », avec leurs équivalents anglais ; pour un particulier, administrateur d'un espace `individual` compris, les deux phrases actuelles ne changent pas ; tests : un agent et un administrateur d'agence `standard` ne lisent plus « qu'à leur demande », un particulier la lit toujours

## Contrat de données

`GET /api/me/profiles` (existant) rend les profils actifs de la personne, avec la nature de chaque agence. L'API ne change pas.

## Direction UX / Artistique

La même ligne d'aide, à la même place ; aucun saut de mise en page à l'arrivée de la réponse.

## Delta à produire

- [x] La phrase des deux blocs (boîte « Publier », assistant) dépend de la qualité d'agent sur la fiche publique.
- [x] Deux clés neuves, `fr` et `en`. Le wolof est en pause : les clés neuves ou déjà en français y portent le texte français.
- [x] Tests des deux blocs.

## Critères d'acceptation

- [x] AC1 — Un agent, et l'administrateur d'une agence `standard`, ne lisent plus « qu'à leur demande », quel que soit leur espace actif.
- [x] AC2 — Un particulier, administrateur d'un espace `individual` compris, lit toujours les deux phrases actuelles.
- [x] AC3 — À plusieurs numéros, l'agent lit que seul son numéro principal figure sur sa fiche.

## Hors périmètre

- Le numéro d'un particulier rendu par l'API de sa fiche (P278.02, réservée au porteur).
- L'aide des numéros du profil (P278.05).

## Notes d'implémentation

- La qualité d'agent se lit sur `GET /api/me/profiles`, tous espaces confondus, et non sur `user.roles`, qui ne dit que
  l'espace actif : un agent passé sur son espace particulier garde sa fiche d'agent.
- Le second numéro ne paraît jamais sur la fiche : dès qu'il est listé, même seul, l'agent lit la phrase qui nomme le
  numéro principal.
- Tant que les espaces sont inconnus (lecture en cours ou refusée), la ligne reste vide : aucune des deux promesses.
- Neuf fichiers de tests antérieurs montent ces blocs sans `QueryClient` ou en doublant `useQuery` : ils reçoivent `SANS_ESPACE`
  (`src/test/espaces-du-compte.ts`), leurs assertions ne changent pas.
- Ablations, chacune remise : sans le profil d'agent → 9 rouges ; sans l'administrateur → 2 ; sans la nature de
  l'agence → 2 ; second numéro seul → 1 ; espaces inconnus traités en particulier → 2.
