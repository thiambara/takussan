---
id: TCK-3491
title: "Un bail ne se crée qu'avec les réglages du bien lus"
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
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-285--écritures-dont-le-corps-dépend-dune-lecture-en-échec"
tags: [front, baux, penalites, resilience, pistes]
---

## Objectif utilisateur

L'agent qui crée un bail pendant une panne ne signe pas, sans le savoir, un bail sans caution, sans pénalité de retard
et sans préavis.

## Contexte

Réf : **P285.03**. Quand `GET /api/leases/defaults` échouait, le formulaire restait ouvert sans un mot et envoyait une
caution à 0, sans pénalité, préavis ni charges. L'API ne reprend pas ces réglages à la création.

**Décision du porteur** : « la création se ferme tant que les réglages du bien choisi ne sont pas lus, et l'échec se dit avec « Réessayer » ; la saisie déjà faite reste ; tests : lecture en 500 → aucun `POST`, puis réessai → caution, pénalité, préavis et charges de l'agence envoyés ; la ligne de `OUVERTES` se retire »

## Contrat de données

Aucun changement d'API : `GET /api/leases/defaults`, `POST /api/leases`.

## Direction UX / Artistique

L'échec se lit au-dessus des boutons d'envoi ; au téléphone, dès l'étape des conditions aussi. Textes communs, aucun neuf.

## Contraintes strictes (métier)

- « Créer le brouillon » et « Envoyer à la signature » restent fermés tant que les réglages du bien choisi ne sont pas
  lus, réponse en cours comprise.
- La saisie faite avant l'échec reste, et l'emporte sur le préremplissage après « Réessayer ».
- Sans bien choisi, les boutons restent ouverts : la validation dit ce qui manque.

## Delta à produire

- [x] `CreateLeaseForm` : fermeture des deux envois, échec dit avec « Réessayer ».
- [x] `lectures-chemin-d-erreur.test.ts` : la ligne de `OUVERTES` se retire, le plafond passe de 31 à 30.
- [x] Tests avec le vrai crochet.

## Critères d'acceptation

- [x] AC1 — Lecture en 500 : une alerte, aucun `POST`.
- [x] AC2 — « Réessayer » : la date et le loyer saisis restent ; caution, pénalité, préavis et charges partent.
- [x] AC3 — Réponse en cours : boutons fermés, sans alerte.
- [x] AC4 — Au téléphone, l'échec se lit aux conditions, puis à l'étape « Vérifier ».

## Hors périmètre

- Faire reprendre ces réglages par l'API quand ils manquent à la création.

## Notes d'implémentation

- La lecture des réglages et la création du bail se jugent sur la même règle (`LeasePolicy::createOn`) : personne qui
  peut créer un bail ne se voit refuser les réglages.
- Deux suites envoyaient un bail dont les réglages étaient simulés absents : elles prennent
  `src/test/doublure-reglages-de-bail.ts`.
- Ablation : la fermeture retirée, 2 rouges ; l'alerte des conditions, 1 ; celle des boutons, 1.
