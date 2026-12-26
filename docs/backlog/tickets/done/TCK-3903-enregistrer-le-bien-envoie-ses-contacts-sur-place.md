---
id: TCK-3903
title: "« Enregistrer les modifications » envoie aussi les contacts sur place"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#88-propertycontact-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md"
tags: [front, annonces, formulaires, pistes]
---

## Objectif utilisateur

L'agent qui saisit un gardien puis enregistre son annonce ne perd pas ce contact sans le savoir.

## Contexte

Réf : **P331.04** du fichier de pistes. La section « Édition » porte deux enregistrements ; celui du bien quittait la page sur un message de succès, contact non envoyé.

## Décision du porteur

> « Enregistrer les modifications » envoie aussi les contacts sur place, seulement s'ils sont modifiés, après le bien ; s'ils sont refusés, la page reste et le dit, comme pour les équipements (TCK-488) ; le bouton « Enregistrer les contacts » reste ; ce bloc prend l'avertissement de fermeture ; livré avec P330.03, dont il emploie l'écriture par différence ; tests : contact saisi et bien enregistré → les deux appels, le bien d'abord ; contacts refusés → aucune navigation, saisie gardée ; contacts intacts → un seul appel ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

`PUT /api/properties/{property}/contacts`, par différence (TCK-3866). Rien de neuf côté API.

## Direction UX / Artistique

Le message d'avertissement des équipements, avec les mots des contacts. La raison du refus reste sous le bloc des contacts.

## Contraintes strictes (métier)

- Le bien d'abord ; refusé, les contacts ne partent pas.
- Les deux écritures partent sous le même espace (TCK-3724).
- Un seul envoi des contacts à la fois, quel que soit le bouton.

## Delta à produire

- [x] L'enregistrement du bien envoie les contacts modifiés, après les équipements.
- [x] L'avertissement de fermeture tient compte des contacts.
- [x] Une clé de texte, `property.form.contactsSaveFailed`.

## Critères d'acceptation

- [x] AC1 — contact saisi, bien enregistré : les deux appels, le bien d'abord, puis la navigation.
- [x] AC2 — contacts refusés, ou appel jamais arrivé : aucune navigation, message, saisie gardée.
- [x] AC3 — contacts intacts : un seul appel.
- [x] AC4 — un contact seul modifié retient la fermeture de la page.

## Hors périmètre

- « Enregistrer et publier » ne se propose que si le formulaire du bien est modifié : un contact seul modifié ne l'ouvre pas (ADR-0154 § 3 inchangé).

## Notes d'implémentation

- Contacts refusés : le bien et ses équipements, déjà en base, deviennent la base du formulaire ; réessayer ne renvoie pas les équipements.
- Une action serveur qui n'arrive pas (réseau coupé) rendait l'écran à la page d'erreur ; elle compte maintenant comme un refus.
- Ablation (formulaire et bloc d'avant) : 4 tests rouges sur 13 de `PropertyDetailTabs.edition-montee.test.tsx`, puis 13 verts.
- L'envoi réussi compte encore jusqu'au rendu qui vide le brouillon : sans quoi le second bouton renvoyait le même contact. Vu à la fusion de TCK-3895, dont le passage par `useEcriture` a déplacé cet instant.
