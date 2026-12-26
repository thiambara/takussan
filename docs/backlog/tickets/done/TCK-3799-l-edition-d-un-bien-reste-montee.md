---
id: TCK-3799
title: "Fiche d'un bien : la section « Édition » garde la saisie quand on passe ailleurs"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-331--gestes-offerts-à-côté-dune-saisie-non-enregistrée"
tags: [front, saisie, pistes]
---

## Objectif utilisateur

Ajouter une photo ou relire un document pendant qu'on corrige une annonce ne fait plus refaire la correction.

## Contexte

Réf : **P331.03** du fichier de pistes ; règle : [ADR-0154](../../../adr/0154-une-saisie-non-enregistree-ne-se-perd-pas-en-silence.md). La section n'était montée que choisie, et l'onglet se démontait de même.

## Décision du porteur (déléguée)

> une fois ouverte, la section « Édition » de la fiche d'un bien reste montée et cachée quand on passe à une autre section ou à un autre onglet, formulaire et contacts sur place compris : la saisie est là au retour, sans dialogue ; la barre d'enregistrement, celle de la coque au téléphone comprise, ne se montre que dans la section « Édition », et les autres sections gardent leurs gestes ; la section ne se monte pas avant sa première ouverture ; l'avertissement de fermeture de la page reste actif tant que le formulaire est modifié ; aucun texte neuf, l'API ne change pas ; tests : titre corrigé, puis « Médias », « Aperçu » ou « Documents », puis retour → la correction est là ; au téléphone, formulaire modifié et caché → la barre du bien, pas « Enregistrer » ; reste : un repère sur le bouton « Édition » quand la saisie est en cours, et les champs du calendrier, à mesurer

## Delta attendu

- [x] `PropertyDetailTabs` : une fois ouverte, la section « Édition » (formulaire et contacts sur place) reste montée et cachée ; l'onglet « Annonce » aussi (`keepMounted`), sans ses autres sections.
- [x] `PropertyForm` : `affiche` faux retire sa barre d'enregistrement (coque du téléphone, bord bas du bureau) sans toucher à la saisie.

## Critères d'acceptation

- [x] Titre corrigé, puis « Médias », « Aperçu » ou « Documents », puis retour : la correction est là, sans dialogue.
- [x] Un contact sur place saisi est gardé de même.
- [x] Au téléphone, formulaire modifié et caché : la barre est celle du bien.
- [x] La section ne se monte pas avant sa première ouverture.
- [x] Fermer la page prévient encore quand le formulaire modifié est caché.

## Reste à faire

un repère sur le bouton « Édition » quand la saisie est en cours, et les champs du calendrier, à mesurer

## Hors périmètre

- L'enregistrement des contacts avec le bien (P331.04, chez le porteur).

## Notes d'implémentation

- Ablations, une par une : sans `affiche`, 1 rouge (téléphone) ; sans `keepMounted`, 1 rouge (« Documents ») ; section non gardée, 5 rouges ; montée d'office, 1 rouge.
