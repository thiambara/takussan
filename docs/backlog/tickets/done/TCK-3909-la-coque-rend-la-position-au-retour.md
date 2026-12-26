---
id: TCK-3909
title: "Au retour, la page de la coque retrouve sa position de défilement"
status: done
phase: P2
family: front
estimate: M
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
tags: [front, console, navigation, pistes]
---

## Objectif utilisateur

Qui revient d'une fiche retrouve sa liste là où il l'avait laissée.

## Contexte

Réf : **P337.03** du fichier de pistes. La règle est celle d'ADR-0156, § 3.

## Décision du porteur

« ADR-0156 § 3 : la coque retient la position de son `<main>` par entrée d'historique et la rend au retour ou à l'avance seulement, quand la hauteur est revenue ; elle y renonce dès que la personne défile ; un lien commence en haut, une ancre garde la sienne, et la relecture d'ADR-0149 ne fait pas perdre la position ; tests : retour contre lien dans les deux coques, et un relevé au navigateur »

## Contrat de données

Aucun appel. La position vit dans `sessionStorage`, comme celle de la liste publique (TCK-335).

## Direction UX / Artistique

Rien de neuf à l'écran.

## Contraintes strictes (métier)

- Là où le document défile (téléphone, ADR-0134), le navigateur continue seul.

## Delta à produire

- [x] `src/lib/position-par-entree.ts`, sorti de `useScrollRestoration` et partagé avec lui.
- [x] `usePositionDuContenu`, monté par la brique `ChangementDePage`.

## Critères d'acceptation

- [x] AC1 — retour : la position revient quand la hauteur est là, dans les deux coques.
- [x] AC2 — un lien vers la même adresse commence en haut, et la position que la page se donne au montage tient.
- [x] AC3 — un défilement de la personne, ou cinq secondes sans la hauteur : la coque y renonce.
- [x] AC4 — un contenu qui raccourcit un instant ne fait pas perdre la position.
- [x] AC5 — relevé au navigateur, dans les deux coques.

## Hors périmètre

- Fermer un filtre ou une feuille par « Précédent » ne change pas de page : la position reste celle du moment.
- La relecture d'ADR-0149, pas encore écrite (P322.08) : l'AC4 joue son effet, pas son code.

## Notes d'implémentation

- ⚠ `const demande = retour; retour = null;`, écrit dans le crochet, ressort du React Compiler avec l'effacement AVANT la lecture. Les tests étaient verts (vitest n'applique pas le compilateur), le navigateur rendait 0. La lecture vit donc dans une fonction de module.
- Les écouteurs de `popstate` sont en capture : React rend la page dans l'événement même, donc peut-être avant eux. Au banc, l'ordre était favorable et la position revenait aussi sans la capture ; un test joue l'ordre contraire.
- L'entrée se nomme par l'API Navigation : la clé posée dans `history.state` se perd au `replaceState` d'un `router.refresh`.
- Ablations : crochet retiré → 6 rouges ; capture retirée → 1 ; lien traité comme un retour → 1.
- Relevé au navigateur (`next build`, API factice à 120 ms, Chrome sans fenêtre, 1440 × 900) : liste quittée à 700 px, retrouvée à 700 deux fois de suite dans `/app/customers` et `/super-admin/users` ; ouverte par un lien, à 0.
