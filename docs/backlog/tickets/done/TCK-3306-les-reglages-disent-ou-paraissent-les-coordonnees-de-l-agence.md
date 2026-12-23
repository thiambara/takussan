---
id: TCK-3306
title: "Les réglages de l'agence disent où paraissent son téléphone et son e-mail"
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
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-278--ce-que-les-écrans-promettent-dun-numéro-de-téléphone"
tags: [front, i18n, contact, pistes]
---

## Objectif utilisateur

Une agence qui remplit ses coordonnées sait qui les verra.

## Contexte

Réf : **P278.08** du fichier de pistes, `validé (délégué)` le 2026-12-23. Critère accordé : V7. Les réglages les disaient reprises par les e-mails et les annonces : ni les uns ni les autres ne les portent.

## Décision du porteur (déléguée)

> dire où paraissent ces coordonnées, sans les servir ailleurs. Agence `standard` : `contact.description` devient « Affichées sur votre fiche publique. Vos locataires voient aussi le téléphone pour régler leur loyer. Vos annonces donnent le numéro de leur contact, pas celui de l'agence. », et `fiche.identite.texte` devient « Le nom que voient vos clients, et les coordonnées de votre fiche publique. ». Espace `individual`, deux clés neuves : « Vos locataires voient ce téléphone pour régler leur loyer. Vos annonces donnent le numéro de leur contact, pas celui-ci. » et « Le nom que voient vos clients, et le téléphone donné à vos locataires. ». Équivalents anglais ; aucune ressource de l'API ne change ; tests : `SectionIdentite` rend le texte de chaque genre d'agence, et aucun des quatre ne promet ces coordonnées dans les e-mails

## Contrat de données

Aucune donnée neuve : la nature de l'agence (`standard`, `individual`), déjà connue de l'écran.

## Direction UX / Artistique

Les mêmes lignes d'aide, aux mêmes places.

## Delta à produire

- [x] Deux textes réécrits et deux clés neuves pour l'espace `individual`, `fr` et `en`. Le wolof est en pause : les clés neuves ou déjà en français y portent le texte français.
- [x] Test de la section Identité, par nature d'agence.

## Critères d'acceptation

- [x] AC1 — Une agence `standard` lit ses deux textes ; un espace `individual`, les siens.
- [x] AC2 — Aucun des quatre ne promet ces coordonnées dans les e-mails.

## Hors périmètre

- Servir le téléphone de l'agence sur ses annonces : aucune ressource de l'API ne change.

## Notes d'implémentation

- La phrase wolof de `contact.description`, seule des quatre à être déjà traduite, garde l'ancienne promesse : le wolof
  est en pause, un texte existant ne se réécrit pas. À reprendre avec lui.
- Ablations, chacune remise : la phrase du groupe « Contact » sans distinguer l'espace `individual` → 1 rouge ; celle du
  titre de section → 1 ; un texte qui cite de nouveau les e-mails → 2.
