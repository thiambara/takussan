---
id: TCK-3787
title: "Un code refusé par une borne dit quand réessayer, sur les quatre écrans d’entrée"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#1-user"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-329--refus-à-code-de-lapi-ramenés-à-une-phrase-générique-sur-les-pages-sans-session"
tags: [front, auth, telephone, invitation, radar, erreurs, pistes]
---

## Objectif utilisateur

Une personne dont le numéro a épuisé ses codes apprend quand elle pourra en redemander un, jusqu’à 24 h, au lieu de « patientez un instant ».

## Contexte

Réf : **P329.04** du fichier de pistes. L’API rend le délai et une phrase localisée (ADR-0033 § 6, TCK-622) ; l’invitation, la connexion, la publication sans compte et la réclamation du Radar testaient le statut 429 avant de les lire.

## Contrat de données

Aucun changement d’API. Lus : 429 `phone.send_limit`, `phone.send_limit_day`, `http.too_many_requests`, et leur `retry_after`.

## Contraintes strictes (métier)

- Un 429 sans délai ni code garde la phrase de l’écran (`porte-par-numero.tck-2604.test.tsx`).
- Aucun texte neuf, aucune borne changée.

## Delta à produire

- [x] `refusDitQuandReessayer()` dans `src/lib/api.ts` : maintenance, 429 avec secondes, 429 codé et rédigé par l’API.
- [x] Demande et vérification du code : invitation, connexion, publication sans compte, réclamation du Radar (refus « Ce n’est pas moi » compris).

## Critères d'acceptation

- [x] AC1 — Sur chaque écran, `phone.send_limit`, `phone.send_limit_day` et le limiteur de la route affichent leur délai.
- [x] AC2 — Un 429 muet garde sa phrase.

## Hors périmètre

- Citer le mot de passe comme issue sur l’invitation : texte neuf.

## Notes d'implémentation

- Le test est un recensement (`refus-qui-dit-quand-revenir.test.tsx`) : une surface par ligne, les mêmes refus sur chacune. Un écran neuf s’ajoute à la table.
- Ablations : le test du statut remis avant le message commun au Radar → 3 rouges ; `refusDitQuandReessayer` rendu faux sur un 429 → 21 rouges.
- Au passage, l’envoi et la vérification du code d’une invitation disent aussi la fin d’une maintenance, par la même fonction (P329.07).
