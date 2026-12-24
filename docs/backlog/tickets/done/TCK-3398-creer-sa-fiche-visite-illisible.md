---
id: TCK-3398
title: "« Créer sa fiche » dit que la visite n'a pas pu être lue, et permet de la relire"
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
    - "docs/features.md#16-crm--relation-client"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-286--pages-serveur-qui-avalent-une-lecture-en-échec"
tags: [front, crm, visites, resilience, pistes]
---

## Objectif utilisateur

L'agent qui crée la fiche d'un visiteur pendant une panne sait que la visite ne sera pas rattachée, et peut la redemander sans perdre sa saisie.

## Contexte

Réf : **P286.10** du fichier de pistes. Toute erreur ouvrait une fiche vierge, sans message. La fiche créée n'était pas liée à la visite, et aucun geste ne la rattache après coup (TCK-2716).

## Décision du porteur (déléguée)

> dire l'échec sans bloquer, pour la visite seulement : quand la lecture de la visite tombe en panne (`natureDeLErreur`, donc ni 401, ni 403, ni 404), le panneau de création montre au-dessus du formulaire « Impossible de charger cette visite. » (texte existant) et « Réessayer » ; la fiche peut quand même se créer, sans rattachement ; une relecture réussie rattache la visite et préremplit comme aujourd'hui, sous le même droit `abilities.create_customer`, en ne remplissant que les champs restés vides ; pour 403 et 404, la fiche vierge reste sans message ; reste : « Nouvelle tâche » depuis une fiche, dont le client ou le bien ne se relit pas

## Delta à produire

- [x] La page distingue la panne (`natureDeLErreur`) du refus et de l'absence.
- [x] Le panneau montre « Impossible de charger cette visite. » et « Réessayer » au-dessus du formulaire.
- [x] La visite relue remplit les champs restés vides et se rattache.

## Critères d'acceptation

- [x] AC1 — 500, 429 et réseau : le message, et la fiche se crée quand même, sans `property_visit_id`.
- [x] AC2 — 401, 403, 404 : la fiche vierge, sans message.
- [x] AC3 — Relue : `property_visit_id` part, un champ déjà saisi reste, un champ vidé ensuite n'est pas rempli de nouveau.
- [x] AC4 — Relue sans `abilities.create_customer` : ni message, ni préremplissage, ni rattachement.

## Hors périmètre

- Tout changement de l'API ou des droits.

## Reste à faire

« Nouvelle tâche » depuis une fiche, dont le client ou le bien ne se relit pas

## Notes d'implémentation

- Le message arrive traduit de la page : `visits` n'entre pas dans le dictionnaire de `/app/customers`.
- Le test d'avant simulait un 403 par une `Error` nue, que `natureDeLErreur` range parmi les pannes : il emploie maintenant de vraies `ApiError`.
- Ablation : panne et refus confondus, 3 rouges ; champs saisis écrasés, 1 rouge ; remplissage à chaque relecture, 1 rouge.
