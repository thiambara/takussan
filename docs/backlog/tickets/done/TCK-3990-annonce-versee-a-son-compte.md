---
id: TCK-3990
title: "Les photos d'une annonce versée ne reviennent qu'au compte qui l'a versée, et tant que son brouillon existe"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-2600, TCK-2601]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-344--brouillons-gardés-longtemps-dont-les-choix-ne-valent-plus"
tags: [front, publication, properties, confidentialite, pistes]
---

## Objectif utilisateur

Qui a publié son annonce depuis un autre appareil repart d'un écran vide, sans les photos de l'ancienne. Sur un ordinateur partagé, personne ne reçoit les photos d'un autre.

## Contexte

Réf : **P344.05** du fichier de pistes. Une annonce commencée sans compte puis versée au brouillon du compte (TCK-2601) laisse dans le navigateur ses photos et une marque, qui ne disait ni quel compte l'avait versée, ni si ce brouillon existait encore.

## Décision du porteur

la marque de versement garde l'identifiant du compte qui a repris l'annonce ; même compte et brouillon du serveur absent → la marque et ses photos s'effacent, et `/publish` rouvre normalement ; autre compte, ou aucun → rien n'est repris ni effacé, et `/publish` se sert normalement ; une marque ancienne, sans compte, ne donne ses photos que si le brouillon du serveur existe ; les 30 jours ne changent pas ; tests : publié ailleurs → aucune photo, marque effacée ; second compte du même navigateur → aucune photo du premier, et le premier les retrouve ; marque ancienne sans brouillon → aucune photo

## Delta à produire

- [x] La marque porte `compte`.
- [x] `/publish` ne mène à la reprise que le compte qui a versé, si son brouillon du serveur existe ; disparu, il efface la marque et ses photos.
- [x] L'assistant connecté applique la même règle avant de reprendre une photo.
- [x] Un visiteur ou un autre compte qui commence une annonce range d'abord la précédente à part, au lieu de l'écraser.

## Critères d'acceptation

- [x] AC1 — publié d'un autre appareil → aucune photo, marque effacée, `/publish` ordinaire.
- [x] AC2 — second compte du même navigateur → aucune photo du premier ; le premier les retrouve, même après que l'autre a commencé, versé ou effacé la sienne.
- [x] AC3 — marque ancienne : photos si le brouillon du serveur existe, aucune sinon, et rien d'effacé.
- [x] AC4 — brouillon du serveur illisible → rien ne s'efface.

## Hypothèses

- Le navigateur ne gardait qu'une annonce. « Rien n'est effacé » et « `/publish` se sert normalement » exigent d'en garder deux : l'annonce versée passe à part, avec ses seules photos (ses valeurs sont au serveur), et se purge à 30 jours de son dernier geste.
- Un compte n'a qu'un brouillon serveur sous cette clé : s'il verse une seconde annonce du même navigateur, elle remplace la première, comme elle le faisait déjà depuis un autre appareil.

## Hors périmètre

- La durée de garde, la déconnexion et l'API ne changent pas.

## Notes d'implémentation

- Le rangement à part se fait en une seule transaction : deux onglets, ou un effet rejoué, lisaient sinon les photos déjà parties et rangeaient une liste vide par-dessus.
- Le moteur IndexedDB n'est joué par aucun test (jsdom n'en a pas). Joué une fois à la main dans Chrome sans interface, deux rangements concurrents compris : conforme.
- Ablations : compte ignoré → 4 rouges ; rien rangé à part → 2 ; brouillon du serveur non lu → 2.
