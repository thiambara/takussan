---
id: TCK-4069
title: "Enregistrer ou envoyer un bloc ne perd plus la saisie d'à côté"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-369--pages-à-plusieurs-enregistrements-indépendants"
tags: [front, saisie, kyc, pistes]
---

## Objectif utilisateur

Une saisie en attente dans un bloc reste là, ou l'écran dit qu'elle n'est pas partie.

## Contexte

Réf : **P369.01**, **P369.02** du fichier de pistes. Changer de langue effaçait un texte de lieu non enregistré, et envoyer le dossier de vérification laissait de côté une pièce choisie mais pas envoyée.

## Contraintes strictes (métier)

- Seules les langues déjà ouvertes restent montées.

## Delta à produire

- [x] `TextesDuLieu` : onglets gardés montés une fois ouverts.
- [x] `VerificationDeLAgence` : l'envoi du dossier est retenu tant qu'une pièce choisie n'est pas envoyée, et la nomme ; bouton « Retirer ».

## Critères d'acceptation

- [x] AC1 — Un texte français modifié survit à un passage par l'anglais.
- [x] AC2 — Une pièce choisie et non envoyée retient l'envoi du dossier ; retirée ou envoyée, il part.

## Hors périmètre

- Les contacts sur place (P331.04) et les gestes à plusieurs requêtes (angle 350).
