---
id: TCK-3304
title: "« Votre annonce est en ligne » ne promet plus que les demandes arrivent sur WhatsApp"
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
    - "docs/features.md#12-recherche--découverte-publique"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-278--ce-que-les-écrans-promettent-dun-numéro-de-téléphone"
tags: [front, i18n, contact, pistes]
---

## Objectif utilisateur

Un particulier qui vient de publier sait où attendre les messages des visiteurs.

## Contexte

Réf : **P278.03** du fichier de pistes, `validé (délégué)` le 2026-12-23. Critère accordé : V7. `lead.received` n'est pas un code mobile : une demande déposée depuis l'annonce n'est jamais envoyée sur WhatsApp.

## Décision du porteur (déléguée)

> réécrire la phrase, sans ouvrir de canal : `property.wizard.enLigne.demandes` devient « Les visiteurs peuvent vous écrire sur WhatsApp au {numero}. Les demandes envoyées depuis l'annonce arrivent dans votre espace. », avec son équivalent anglais ; sa condition (numéro vérifié et déclaré WhatsApp) et `demandesSansWhatsApp` ne changent pas, `lead.received` reste non mobile ; test : l'écran « Votre annonce est en ligne » ne dit plus que les demandes arrivent sur WhatsApp

## Contrat de données

Aucune donnée neuve : le numéro vérifié déclaré WhatsApp, déjà lu par la page.

## Direction UX / Artistique

La même ligne, à la même place, sous la même condition ; seuls les mots changent.

## Delta à produire

- [x] `property.wizard.enLigne.demandes` réécrite en `fr` et `en`. Le wolof est en pause : les clés neuves ou déjà en français y portent le texte français.
- [x] Test de l'écran.

## Critères d'acceptation

- [x] AC1 — Avec un numéro WhatsApp, l'écran dit que les visiteurs peuvent y écrire et que les demandes arrivent dans l'espace.
- [x] AC2 — Sans numéro WhatsApp, la phrase ne change pas.

## Hors périmètre

- Envoyer les demandes sur WhatsApp : `lead.received` reste non mobile.

## Notes d'implémentation

- Ablation : l'ancienne phrase remise → le test de l'écran rougit (1 sur 12).
