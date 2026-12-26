---
id: TCK-3956
title: "Des personas à la fois du personnel et bailleur d'une agence standard"
status: done
phase: P2
family: technique
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  models:
    - "docs/models-spec.md#34-ownerprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-342--une-personne-deux-profils-dans-la-même-agence"
tags: [back, seeders, tests, personas, bailleur, pistes]
---

## Objectif utilisateur

Qui développe ou relève un écran ouvre l'application comme un agent, ou un administrateur, qui est aussi bailleur de son agence.

## Contexte

Réf : **P342.10** du fichier de pistes. Aucun compte de la base de développement ne tient les deux profils dans une même agence `standard`, et aucune aide de test ne fabrique ce cas : les défauts P342.01 à P342.09 ne s'y voyaient pas.

## Décision du porteur (déléguée)

> les doubles rejoignent les personas à la demande (`PersonasDeFideliteSeeder`), jamais le jeu de `migrate:fresh --seed` : une agence `standard` neuve, à slug fixe `personas-…`, distincte de `personas-agence` dont l'accueil presque vide sert déjà de relevé ; trois comptes sous `@personas.takussan.test`, sans téléphone : un administrateur aussi bailleur (administrateur principal de cette agence), un agent aussi bailleur, un bailleur seul ; un bien `private` au nom de chacun ; `RetirerPersonasDeFideliteSeeder` retire l'agence, ses biens et ses comptes ; dans `CreatesAgencyMembers`, deux aides neuves, l'administrateur aussi bailleur (avec sa 2FA, comme `agencyAdmin`) et l'agent aussi bailleur, sans changer les aides existantes ; aucune migration, aucun code de `app/` ; tests, dans `PersonasDeFideliteSeederTest` : semer deux fois ne crée rien de plus, retirer rend la base d'avant, chaque double tient ses deux profils `active` dans l'agence `standard` ; reste : les clés de ces personas dans `takussan-web/scripts/fidelite/personas.json`, chemin que l'implémenteur ne modifie pas

## Reste à faire

les clés de ces personas dans `takussan-web/scripts/fidelite/personas.json`, chemin que l'implémenteur ne modifie pas

## Contraintes strictes

- Le jeu de `migrate:fresh --seed` et les personas existantes ne changent pas.
- Les aides existantes de `CreatesAgencyMembers` ne changent pas.
- Aucune migration, aucun fichier de `app/`.

## Delta à produire

- `PersonasDeFideliteSeeder` : l'agence des doubles, ses trois comptes, un bien `private` chacun.
- `RetirerPersonasDeFideliteSeeder` : le slug de cette agence.
- `CreatesAgencyMembers` : `agencyAdminAndOwner()`, `agencyAgentAndOwner()`.
- `PersonasDeFideliteSeederTest`.

## Critères d'acceptation

- [x] Semer deux fois ne crée rien de plus ; retirer rend la base d'avant.
- [x] Chaque double tient ses deux profils `active` dans l'agence `standard` ; le troisième compte n'est que bailleur.
- [x] Chacun des trois est titulaire d'un bien `private` ; aucun n'a de téléphone.

## Hors périmètre

- Le jeu de démonstration de `migrate:fresh --seed`.

## Notes d'implémentation

- Ablation : sans le profil de bailleur de l'agent, le test des deux profils rougit sur `agent-et-bailleur@…` ; avant le seeder, 5 comptes au lieu de 8.
- La base de développement n'est pas semée par ce ticket : la commande est celle de TCK-2798.
