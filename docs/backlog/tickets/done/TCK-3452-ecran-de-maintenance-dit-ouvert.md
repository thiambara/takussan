---
id: TCK-3452
title: "Écran de maintenance : hors d'une fenêtre « Hors ligne » en cours, il dit « Takussan est ouvert »"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md"
tags: [front, maintenance, i18n, pistes]
---

## Objectif utilisateur

Une personne arrivée sur `/maintenance` apprend que Takussan est ouvert dès qu'il l'est, et peut en repartir.

## Contexte

Réf : **P294.03** du fichier de pistes (angle 294). TCK-218 réserve cette page au mode `down` ; l'écran ne lisait que `window`, jamais `active` ni `mode`, et gardait son texte de panne une fois la fenêtre finie.

### Décision du porteur (déléguée)

> l'écran `/maintenance` cesse de dire que le site est fermé quand il ne l'est pas : dès qu'un statut est lu avec succès et qu'aucune fenêtre `down` n'est en cours (pas de fenêtre, fenêtre terminée, seulement annoncée, ou d'un autre mode), le titre devient « Takussan est ouvert » (`en` : « Takussan is open » ; `wo` : le texte français), sans surtitre, message de panne ni heure de retour, avec un lien « Aller à l'accueil » (`en` : « Go to the home page ») vers `/` ; tant que le statut n'est pas lu, ou si sa lecture échoue (502 du relais), l'écran garde le texte de panne d'aujourd'hui ; aucune redirection automatique ; tests : `down` en cours puis statut sans fenêtre → « Takussan est ouvert » et le lien, plus de texte de panne ; ouverture directe hors fenêtre → de même ; fenêtre `down` annoncée mais pas commencée → de même ; 502 → texte de panne ; reste : le retour à la page d'origine, à décider avec P294.04, car recouvrir la page au lieu de la quitter le rendrait inutile

## Reste à faire

- le retour à la page d'origine, à décider avec P294.04, car recouvrir la page au lieu de la quitter le rendrait inutile

## Contrat de données

`GET /api/maintenance/status` (existant) : `active`, `window.mode`. Aucun changement d'API.

## Delta à produire

- [x] L'écran distingue « fermé » (statut non lu, en échec, ou fenêtre `down` en cours) et « ouvert ».
- [x] Deux libellés neufs, dans les trois langues (`wo` : le texte français, wolof en pause).
- [x] Tests de l'écran, passés au harnais commun.

## Critères d'acceptation

- [x] AC1 — `down` en cours, puis statut sans fenêtre : « Takussan est ouvert » et le lien vers `/`, plus aucun texte de panne ni surtitre.
- [x] AC2 — Ouverture directe hors fenêtre, fenêtre `down` annoncée, fenêtre `read_only` en cours : de même.
- [x] AC3 — 502 du relais, à la première lecture ou après une lecture réussie : texte de panne.
- [x] AC4 — `down` en cours : message de l'opérateur et heure de retour, inchangés.
- [x] AC5 — Aucune redirection automatique.

## Hors périmètre

- Le retour à la page d'origine (ci-dessus) et le bandeau (P294.04).
- La fraîcheur du statut en cache après la fin d'une fenêtre (P294.10).

## Notes d'implémentation

- `MaintenanceBanner` et l'écran partagent la clé `['maintenance-status']`, et le bandeau y range `null` quand le relais échoue : `isSuccess` seul aurait dit « ouvert » sur un 502. L'écran exige donc aussi un statut non nul.
- Le test « une fenêtre annoncée » servait en fait un statut `active` sans `mode` : il porte maintenant `mode: 'down'`, sous le nom de fenêtre en cours.
- Ablation : chacune des quatre conditions retirée (statut nul, lecture en échec, `active`, `mode`) rougit un test, un seul, le sien.
- Aucun essai au navigateur.
