---
id: TCK-4035
title: "Un bien appartient toujours à une agence : la base l'exige, les tests ne jouent plus que des cas réels"
status: done
phase: P2
family: technique
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#3-property"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-341--états-posés-par-les-tests-quaucune-route-ne-donne"
tags: [back, biens, migration, tests, pistes]
---

## Objectif utilisateur

Chaque bien est géré dans un espace, celui de son agence ou celui de l'hôte individuel ; aucun ne reste hors de tout espace.

## Contexte

Réf : **P341.08** du fichier de pistes. ADR-0157, points 1 à 4. Les trois créateurs de biens (création, duplication, Radar) posent tous une agence : relu. Il reste un orphelin, en préproduction.

## Décision du porteur

ADR-0157, points 1 à 4 : une migration rattache chaque bien sans agence, lignes supprimées comprises, à l'espace `individual` dont son auteur est l'administrateur principal, journalise, tient le compteur de biens, puis rend `properties.agency_id` obligatoire et remplace `nullOnDelete` par `restrictOnDelete` ; un bien sans espace où aller arrête la migration avec son identifiant, sans rien écrire ; la fabrique de `Property` pose une agence par défaut, et les tests qui posaient un bien sans agence passent à l'hôte individuel réel ou disparaissent s'ils ne jouaient que ce cas ; tests de la migration : bien orphelin d'un hôte → rattaché, statut et visibilité inchangés ; orphelin sans espace → arrêt, rien d'écrit ; suppression d'une agence qui a un bien → refusée ; `down()` joué

## Contraintes strictes

- Rien n'est écrit si un seul orphelin n'a pas d'espace où aller, ou en a plusieurs.
- Titulaire, statut et visibilité ne bougent pas.
- Un bail, une réservation, une fiche ou un fil sans agence gardent leurs règles.
- Aucune branche « bien sans agence » de `app/` n'est retirée ici : c'est P341.09.

## Delta à produire

- [x] Migration `2026_12_26_403500_require_agency_id_on_properties` : rattachement journalisé, compteur, `NOT NULL`, `restrictOnDelete`, `down()`.
- [x] `PropertyFactory` : l'agence de l'auteur par défaut, sinon son espace d'hôte (`UserFactory::ouvrirSonEspace()`).
- [x] `DocumentFactory` : sans porteur précisé, un bien du téléverseur.
- [x] Les tests qui posaient un bien sans agence passent à l'hôte individuel ou à une agence ; ceux qui ne jouaient que ce cas disparaissent.

## Critères d'acceptation

- [x] AC1 — bien orphelin d'un hôte → rattaché, statut et visibilité inchangés, journal et compteur à jour.
- [x] AC2 — orphelin sans espace où aller → arrêt avec son identifiant, rien d'écrit.
- [x] AC3 — un bien sans agence, ou la destruction d'une agence qui a un bien → refusés par la base.
- [x] AC4 — `down()` rend la colonne nullable et l'ancienne clé.

## Hors périmètre

- Retirer les branches « bien sans agence » (P341.09, un domaine par livraison).
- `docs/models-spec.md` dit encore la colonne nullable et `nullOnDelete` : `/sync-specs`.

## Notes d'implémentation

- Ablation : `up()` neutralisé, 4 des 5 tests de la migration rougissent ; le cinquième joue `down()`.
- Un bien « personnel » n'est plus celui d'un particulier sans titre mais celui d'un administrateur d'espace. Les tests l'ont montré : la 2FA est exigée pour rembourser, la fiche client se lit, l'effacement du compte ferme l'espace au lieu de dépublier l'annonce.
- Un hôte individuel ne peut pas resoumettre un bien rejeté : `agency.standard_only` ferme la route. C'était déjà vrai avant ce ticket.
- `ouvrirSonEspace()` pose le rôle d'agence à la main : sous `createQuietly()` ou `Event::fake()`, `HasAgencyRole` ne le pose pas.
- La règle « parent de la même agence » à la création d'un lot n'est plus atteinte par un compte ordinaire : l'autorisation refuse avant, en 403.
- Un tiers rattaché par la seule fiche client lit la visite sans la fiche (TCK-590) ; l'ancien test ne la lisait que sur un bien sans agence. Le locataire d'un bail est une fiche de l'agence du bien, même chez l'hôte.
