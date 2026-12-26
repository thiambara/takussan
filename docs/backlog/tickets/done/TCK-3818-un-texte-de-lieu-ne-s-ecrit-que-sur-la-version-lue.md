---
id: TCK-3818
title: "Un texte de lieu ne s'enregistre que sur la version lue"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#137-placetext-"
  adr:
    - "docs/adr/0153-une-ecriture-sur-une-lecture-perimee.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-330--écritures-dapi-qui-remplacent-une-liste-entière-sans-juger-la-version-lue"
tags: [back, front, textes-de-lieu, console, pistes]
---

## Objectif utilisateur

Un opérateur ne remplace plus sans le savoir le texte qu'un collègue vient d'écrire, ni à la main ni par un brouillon de l'IA.

## Contexte

Réf : **P330.06** du fichier de pistes. « Publier » nommait déjà la version lue ; l'enregistrement et le brouillon, non. À l'écran, une relecture remplaçait la saisie en cours.

## Décision du porteur (déléguée)

> `PUT` et `draft` d'un texte de lieu portent l'`updated_at` lu, et rendent 409 `place_text.changed` si le texte a changé ; la saisie reste, avec « Ce texte a été modifié entre-temps : votre saisie n'est pas enregistrée. », la version enregistrée affichée et deux gestes, « Repartir de la version enregistrée » et « Enregistrer la mienne », qui renvoie la version qu'on vient de lire ; pour l'IA, la version d'avant l'appel est comparée à celle sous verrou, et si elle a changé rien n'est écrit, avec « Ce texte a été modifié pendant la rédaction : le brouillon de l'IA n'a pas été enregistré. » ; tests : les deux cas de l'entrée, et « Enregistrer la mienne » → 200 ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `PUT` et `POST …/draft` sur `/api/admin/places/{type}/{id}/texts/{locale}` : `updated_at` exigé, `null` s'il n'y avait pas de texte.
- 409 `place_text.changed` si le texte enregistré n'est plus celui-là ; rien n'est écrit. 422 si la clé manque.

## Contraintes strictes (métier)

- La saisie ne se perd ni sur un refus, ni sur une relecture.
- Un brouillon demandé sur une version déjà périmée n'appelle pas le modèle.

## Delta à produire

- [x] `UpdatePlaceTextRequest::versionLue()`, `DraftPlaceTextRequest`, et le jugement sous verrou dans `ecrireLeContenu()`.
- [x] `TextesDuLieu` : la saisie ne se remonte plus sur une relecture ; version enregistrée et deux gestes.
- [x] Textes `conflict.*` en `fr` et `en`, français en `wo`.

## Critères d'acceptation

- [x] AC1 — Enregistrer sur une version changée : 409, le texte du collègue reste, la saisie aussi.
- [x] AC2 — « Enregistrer la mienne » : 200, avec la version qu'on vient de lire.
- [x] AC3 — Un texte écrit pendant la rédaction n'est pas remplacé par le brouillon.
- [x] AC4 — « Repartir de la version enregistrée » remplace la saisie.

## Hors périmètre

- Le message de « Publier », qui demande encore de recharger la page.
- Fusionner deux textes.

## Notes d'implémentation

- `updated_at` est à la seconde : deux écritures dans la même seconde ne se distinguent pas. C'est la même limite que pour « Publier ».
- Deux premiers textes écrits en même temps n'ont aucune ligne à verrouiller : l'index unique les départage, et le perdant reçoit le même 409.
- L'éditeur ne porte plus de `key` tirée du texte : c'est elle qui effaçait la saisie quand la relecture d'après refus rendait un autre texte. Une relecture qui trouve un autre texte le dit donc avant même l'envoi.
- « Version enregistrée », au-dessus du texte du collègue, est un libellé ajouté : la décision demandait de l'afficher sans le nommer.
- L'API et l'écran se déploient ensemble : un écran d'avant reçoit 422 en enregistrant, jusqu'à son rechargement.
- Ablations : version jamais jugée, 5 rouges ; jugée hors verrou seulement, 3 rouges ; écran d'avant remis, 5 rouges.
