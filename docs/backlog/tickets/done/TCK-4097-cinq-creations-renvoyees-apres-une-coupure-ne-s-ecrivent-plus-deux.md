---
id: TCK-4097
title: "Cinq créations renvoyées après une coupure ne s'écrivent plus deux fois"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#110-documents--contrats"
    - "docs/features.md#16-crm--relation-client"
  adr:
    - "docs/adr/0072-une-cle-d-idempotence-commune-pour-les-ecritures-rejouees.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-397--créations-post-sans-clé-didempotence"
tags: [api, front, idempotence, pistes]
---

## Objectif utilisateur

Un état des lieux, un document, une note, une fiche client ou une visite renvoyés après une réponse perdue rendent la première écriture.

## Contexte

Réf : **P397.01**, **P397.02**, **P397.03**, **P397.04**, **P397.05** du fichier de pistes. Cinq routes de création n'avaient pas de clé d'idempotence : le même envoi écrivait deux fois, ou, pour la visite, se faisait refuser par le créneau qu'il venait de prendre.

## Décision du porteur (déléguée)

> L'ADR-0072 est amendé plutôt que remplacé : la règle ne change pas, seule la liste des routes grandit.

## Contraintes strictes (métier)

- ADR-0072 : intergiciel après `throttle`, en-tête facultatif, un refus n'est jamais rangé.
- La demande de visite du visiteur garde son propre rapprochement (§ 8).

## Delta à produire

- [x] `idempotent` sur `inventories.store`, `documents.store`, `customers.store`, `customer-notes.store`, `property-visits.store`.
- [x] Option `idempotence` de `useCreateInventory`, `useUploadDocument`, `usePlanVisit` ; clé renouvelée à la fermeture des dialogues qui restent montés.
- [x] `useCleIdempotence` pour la fiche client (formulaire, création guidée, locataire depuis le bail) et la note du fil.
- [x] ADR-0072 amendé.

## Critères d'acceptation

- [x] AC1 — Chaque création renvoyée sous la même clé, 30 s plus tard → 201, `Idempotent-Replayed: true`, une seule ligne, aucun second avis.
- [x] AC2 — Échec à l'écran puis nouvel essai → même clé ; après un succès → clé neuve.
- [x] AC3 — `IdempotentRoutesTest` liste les cinq routes.

## Hors périmètre

- Reversement, devis et facture de prestataire, paiement ignoré : un second envoi y est déjà refusé sans rien écrire.
- Aucune route ne crée de dépense.
- La tâche relève de P350.03.
