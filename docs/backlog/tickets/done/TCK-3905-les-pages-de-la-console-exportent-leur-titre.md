---
id: TCK-3905
title: "Ouverte directement, chaque page de la console garde son titre d'onglet"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  adr:
    - "docs/adr/0156-au-changement-de-page-la-coque-annonce-place-le-focus-et-rend-la-position.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md"
tags: [front, console, titres, pistes]
---

## Objectif utilisateur

L'opérateur qui ouvre plusieurs onglets de la console reconnaît « Utilisateurs », une personne, une demande ou un portefeuille.

## Contexte

Réf : **P337.01** du fichier de pistes. Le titre posé par l'écran était repris par celui des métadonnées, arrivé après lui. Les titres attendus sont ceux de TCK-3087.

## Contrat de données

Rien de neuf : la page serveur ne lit que les gestes, déjà lus par la mise en page.

## Direction UX / Artistique

Aucun texte neuf.

## Contraintes strictes (métier)

- La page des utilisateurs, devenue serveur, passe par la garde de page avant toute lecture.
- Le nom d'une personne ne se lit pas au serveur pour le titre (lecture journalisée).

## Delta à produire

- [x] `/super-admin/users` : page serveur, titre exporté, liste cliente inchangée.
- [x] Un seul moyen de nommer l'onglet depuis un écran, pour les trois fiches.
- [x] Une garde : chaque page de la console qui rend un écran exporte un titre des dictionnaires.

## Critères d'acceptation

- [x] AC1 — la page des utilisateurs exporte « Utilisateurs · Console Takussan » sans rien lire.
- [x] AC2 — le titre des métadonnées arrivé après le nom d'une fiche ne le reprend pas.
- [x] AC3 — l'écran parti, son nom quitte l'onglet et ne recouvre pas celui de la page suivante.
- [x] AC4 — une page de la console sans titre fait rougir la garde.

## Hors périmètre

- Les mots des titres (P337.06), et le titre des fiches de `/app` (P337.04, au porteur).

## Notes d'implémentation

- Le navigateur lit le premier `<title>` de `<head>`, et React insère toujours le sien devant : `document.title = …` réécrivait de plus la balise de Next. Le nom a donc sa propre balise, remise devant à chaque arrivée.
- Le recensement des titres de `/app` (TCK-382) sert aux deux gardes : `src/test/titres-d-onglet.ts`.
- Ablations : page cliente d'avant → 1 rouge ; observateur retiré → 1 rouge.
