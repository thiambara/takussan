---
id: TCK-3094
title: "Labo de palettes : un composant flottant qui fait basculer la palette du site, en local et en préproduction"
status: done
phase: P2
family: technique
estimate: M
wave: null
created: 2026-12-17
updated: 2026-12-17
depends_on: []
blocks: []
spec_refs:
  features:
    - docs/design-guidelines.md
  models: []
tags: [technique, design, outillage, preproduction, porteur]
---

## Objectif utilisateur

Le porteur veut essayer d'autres palettes sur le vrai site : passer d'une palette à l'autre, ou entrer la sienne, sans
toucher au code. L'outil se montre en local et sur la préproduction, jamais en production (ADR-0146).

## Contrat

- Un composant flottant : il se déplace (poignée, au doigt comme à la souris, borné à la fenêtre), se réduit en
  pastille et se déplie (clic ou `Alt + P`). Position, état et choix se gardent d'un chargement à l'autre.
- Six palettes : la charte (Lin, lue dans `palette-de-la-charte.ts`, jamais recopiée — ADR-0145) et cinq marques
  relevées sur mobbin.com/colors/brand le 2026-12-16 : Apple, Airbnb, Stripe, Linear, Revolut.
- Une palette personnelle : six graines (fond, surface, encre, primaire, accent, bordure) au nuancier ou en
  hexadécimal ; générée depuis le primaire ; collée (JSON exporté, codes, ou un seul code qui engendre le reste).
- Les graines dérivent TOUS les jetons de marque (`deriverJetons`), plus le primaire des portées `.dark`. Les jetons
  sémantiques ne bougent pas.
- Lisibilité WCAG de la palette active (texte, texte secondaire, bouton, lien, pastille), export CSS et JSON,
  « maintenir pour voir l'original », retour à la charte.
- Pas de clignotement : un script du `<head>` repose la dernière feuille avant la peinture.
- Visibilité : `outilsDePreproductionVisibles()` (local, `preview.takussan.com`). En production, rien n'est rendu ni
  servi, libellés compris.

## Vérification

- `src/lib/__tests__/outils-de-preproduction.test.ts` — la porte, hôtes sosies compris.
- `src/components/labo-de-palettes/__tests__/` — couverture des jetons de marque, contrastes, collage, panneau,
  script du `<head>`.
- `porte-du-layout.test.ts` — le câblage : composant et script du `<head>` derrière la porte, dans le layout racine.
- Au navigateur (`next dev`, API éteinte, 2026-12-17) : à 1280, bascule, glisser du panneau ET de la pastille (le clic
  qui suit un glisser ne déplie pas), dépliage borné à la fenêtre, rechargement sans clignotement, aucun avertissement
  d'hydratation ; à 390, placement au-dessus de la barre d'onglets publique et panneau tenu dans l'écran.
- **Non vérifié au navigateur** : `/app` (placement au-dessus de sa barre d'onglets) et les portées `.dark` de
  `/super-admin`, faute d'API locale.
