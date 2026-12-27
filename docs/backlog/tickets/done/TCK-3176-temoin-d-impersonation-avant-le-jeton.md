---
id: TCK-3176
title: "Pendant une impersonation, le témoin de session l'emporte sur le jeton de la page"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#83-impersonationsession-"
  adr:
    - "docs/adr/0055-impersonation-en-lecture-seule-sans-jeton-dans-la-page.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-254--console-super-admin-refondue-et-impersonation"
tags: [front, impersonation, pistes]
---

## Objectif utilisateur

Dans tous ses onglets, l'opérateur en session d'impersonation lit en tant que la cible, et n'écrit rien en son propre nom.

## Contexte

Réf : **P254.04** du fichier de pistes.

**Décision du porteur** : « pendant une session d'impersonation, le témoin de session l'emporte sur le jeton de la page pour tout appel de l'espace applicatif, dans tous les onglets, et le lien du bandeau charge la page en entier ; test : témoin posé et jeton fourni → le relais, sans `Authorization` (ADR-0055, amendement du 2026-12-23) »

## Contrat de données

- `/api/impersonation/proxy/*` (relais du front), inchangé : il ajoute le jeton d'impersonation côté serveur.

## Contraintes strictes (métier)

- Dans l'espace applicatif, aucun appel du navigateur ne porte le jeton de l'opérateur pendant la session.
- La console (`/super-admin`) garde le jeton de l'opérateur : c'est son espace (ADR-0055 § 6).

## Delta à produire

- [x] `passeParLeRelais(jeton)`, seule règle, lue par `apiRequest`.
- [x] `appelDirect(chemin, jeton)` pour les `fetch` qu'`apiRequest` ne porte pas (PDF, CSV, archives, envoi `keepalive`).
- [x] Le lien « Ouvrir son espace » du bandeau de la console charge la page en entier.

## Critères d'acceptation

- [x] AC1 — Témoin posé et jeton fourni : `apiRequest` part au relais, sans `Authorization` ni profil actif.
- [x] AC2 — De même pour `appelDirect`, avec ou sans jeton.
- [x] AC3 — Dans la console, un appel avec jeton part à l'API avec ce jeton.
- [x] AC4 — Un clic sur « Ouvrir son espace » n'est pas intercepté par le routeur.

## Hors périmètre

- Le parcours à deux onglets dans un vrai navigateur, non rejoué.

## Notes d'implémentation

- Ablation : la clause du jeton retirée, AC1 et AC2 rougissent ; `next/link` remis, AC4 rougit. Pour AC4, le vrai
  `next/link` sans routeur monté laisse passer tout clic : le test le double, sinon il serait vert avec lui.
- Dix `fetch` directs composaient eux-mêmes adresse et `Authorization`. Sans jeton, pendant une session, ils visaient
  l'API sans identité (401) : ils passent désormais par le relais.
