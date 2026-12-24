---
id: TCK-3357
title: "Un bien approuvé mais resté hors ligne ne s'annonce plus « en ligne »"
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
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#modération-tck-597"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-279---publié---en-ligne---ce-que-disent-les-gestes-dun-bien-que-la-modération-ou-la-vérification-retient"
tags: [back, front, biens, moderation, notifications, pistes]
---

## Objectif utilisateur

Le titulaire et le modérateur d'un bien approuvé savent s'il est visible du public ou s'il reste à le publier.

## Contexte

Réfs : **P279.01** et **P279.02** du fichier de pistes, `validé (délégué)`, même cause : l'avis et les écrans ne lisent pas l'état du bien. Critère accordé : V7 (textes). L'approbation n'écrit ni la visibilité ni la date de publication ; ADR-0043 § 4 connaît déjà « publiable, pas encore public ».

## Décision du porteur (déléguée) — P279.01

> les textes suivent l'état réel ; l'approbation ne change ni la visibilité ni la date de publication. Pour un bien approuvé mais pas en ligne (`is_online` faux) : l'avis à son titulaire devient « Votre bien « … » a été approuvé. Il n'est pas encore en ligne : il reste à le publier depuis sa fiche. », sous un code d'avis distinct, les avis déjà envoyés restant tels quels ; l'écran de modération affiche « Bien approuvé. Il n'est pas encore en ligne : il reste à le publier. », d'après `is_online` rendu par la réponse d'approbation ; le bandeau de la fiche dit « Bien approuvé, pas encore en ligne ». Avant l'approbation, « en ligne une fois approuvé » (`sentForReview`) ne se dit qu'après « Publier » ; après un changement de statut, l'écran dit seulement « Envoyé pour validation à l'administrateur de l'agence. » ; le bandeau d'attente ne promet la mise en ligne que si le bien n'est ni privé ni jamais publié (`offline_reasons`). Un bien réellement en ligne garde ses textes d'aujourd'hui ; `en` traduit, `wo` porte le français

## Décision du porteur (déléguée) — P279.02

> même avis et même bandeau que P279.01 pour un bien approuvé mais pas en ligne : après la levée du verrou, le titulaire lit « Votre bien « … » a été approuvé. Il n'est pas encore en ligne : il reste à le publier depuis sa fiche. », jamais « maintenant visible » ; le bien reste privé et dépublié, comme aujourd'hui ; pas de bouton neuf dans le bandeau, « Publier » est déjà au menu de la fiche. Test propre à ce cas : annonce masquée, resoumise, approuvée par la console

## Contrat de données

- `POST /api/properties/{id}/approve` rend aussi `data.is_online`, jugé par `Property::isOnline()` après l'approbation.
- Code d'avis neuf `property.approved_offline` (paramètre `property`), rendu par l'API et par la cloche ; `property.approved` ne change pas.
- `offline_reasons` et `is_online` de la fiche, déjà servis.

## Delta à produire

- [x] `PropertyModerationService::approve()` : `is_online` jugé une fois, passé à l'avis et à la réponse.
- [x] `PropertyApprovedNotification` : le code suit l'état du bien ; textes API et front en `fr` et `en`, `wo` porte le français.
- [x] Écran de modération, bandeau de la fiche (approuvé et en attente), message après un changement de statut.

## Critères d'acceptation

- [x] AC1 — Brouillon privé → « Disponible » → approbation : `is_online` faux, bien toujours privé et sans date de publication, avis `property.approved_offline`.
- [x] AC2 — Annonce masquée, resoumise, approuvée par la console : même avis, jamais « visible ».
- [x] AC3 — Bien réellement mis en ligne : avis et textes d'avant.
- [x] AC4 — Bandeau : « Bien approuvé, pas encore en ligne » hors ligne ; en attente, aucune promesse à un bien privé ou jamais publié.
- [x] AC5 — « en ligne une fois approuvé » ne se dit qu'après « Publier ».

## Hors périmètre

- La date de publication posée à l'approbation (P279.05).
- Un bouton « Publier » dans le bandeau : il est déjà au menu de la fiche.
- Les avis déjà envoyés, qui gardent leur code.

## Notes d'implémentation

- `$online` est déclaré avec sa valeur dans l'avis, et non promu au constructeur : un avis mis en file avant la livraison se désérialise sans lui et garde son texte.
- Le bandeau d'attente ne promet rien quand `offline_reasons` n'est pas servi : l'écran ne sait pas.
- L'avis hors ligne n'est pas classé « à traiter » : son titulaire peut être un bailleur qui ne publie pas.
- Ablations, chacune remise : avis sans l'état → 2 rouges ; « Publier » sans sa promesse → 2 rouges (liste et fiche). Les autres textes : 7 rouges constatés avant le correctif.
- Écrans non ouverts au navigateur.
