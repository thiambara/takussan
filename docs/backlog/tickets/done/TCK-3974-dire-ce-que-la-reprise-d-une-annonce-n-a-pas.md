---
id: TCK-3974
title: "L'assistant connecté dit que les photos et les contacts sur place ne sont pas gardés avec le brouillon"
status: done
phase: P1
family: applicatif
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-2600, TCK-2601]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#70-wizarddraft-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-344--brouillons-gardés-longtemps-dont-les-choix-ne-valent-plus"
tags: [front, property, drafts, pistes]
---

## Objectif utilisateur

Qui reprend une annonce sait, avant de publier, que ses photos et le numéro du gardien sont à remettre.

## Contexte

Réf : **P344.06** du fichier de pistes. L'assistant connecté disait « là où vous l'aviez laissé », alors que le brouillon du compte ne porte ni photo ni contact sur place (ADR-0093 § 6). Le bien se publiait sans eux.

## Décision du porteur (déléguée)

> l'assistant connecté ne garde rien de plus ; sous les contacts sur place, il montre la phrase qui existe déjà sans compte (« Ces contacts ne sont pas gardés si vous quittez la page »), et à la reprise il dit que les photos et les contacts sont à remettre, seulement pour ce que la reprise n'a pas ; tests : reprise sans photos ni contacts → l'écran le dit ; reprise avec des photos gardées localement → il ne parle que des contacts ; première saisie → aucune phrase de reprise ; textes en `fr` et `en`, texte français en `wo`

## Hypothèses (mode sans humain)

- Le brouillon ne dit pas s'il y avait des photos ou des contacts : la phrase se met au conditionnel (« si vous en aviez ajouté »).
- La proposition d'un bailleur n'a pas de contacts sur place : la reprise n'y parle que des photos.
- Quand l'écran dit déjà que les photos sont restées sur un autre appareil (TCK-2601), la phrase neuve ne parle que des contacts.

## Delta à produire

- [x] La phrase des contacts passe dans l'assistant lui-même, sous le cadre, pour les deux entrées ; sa clé quitte `publishRedirect` pour `property.contacts`.
- [x] À la reprise, une phrase de plus, qui vit autant que « Nous avons repris votre brouillon ».

## Critères d'acceptation

- [x] AC1 — reprise sans photos ni contacts : les deux sont dits à remettre ; la phrase part au premier pas.
- [x] AC2 — reprise avec des photos gardées dans ce navigateur : seuls les contacts sont dits.
- [x] AC3 — première saisie : aucune phrase de reprise, bandeau de la proposition compris.
- [x] AC4 — sous les contacts sur place, la phrase est la même avec et sans compte.

## Hors périmètre

- Garder des photos ou des contacts au brouillon du compte.
- `/publish`, qui dit déjà où sont ses photos.

## Notes d'implémentation

- Les photos gardées dans le navigateur se lisent après le montage : la phrase attend cette lecture, sinon elle les annoncerait perdues un instant.
- Ablations : photos et contacts toujours dits → 3 rouges ; phrase non liée à la reprise → 1 rouge (vert au premier essai : hors proposition, le bandeau n'est pas monté ; un cas a été ajouté) ; phrase des contacts retirée → 2 rouges.
