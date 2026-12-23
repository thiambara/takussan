---
id: TCK-3162
title: "Les cartes du devis et de la tournée perdent leurs gestes et l'adresse avec la fiche"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-262--écran-resté-ouvert-quand-le-droit-tombe-ou-que-la-relecture-échoue"
tags: [front, maintenance, pistes]
---

## Objectif utilisateur

Le bailleur ou le prestataire à qui une intervention est retirée ne voit plus ses gestes ni l'adresse du logement.

## Contexte

Réf : **P262.06** du fichier de pistes.

Les cartes lisent la fiche pour `abilities` et `access`, et ignoraient son erreur. React Query garde la dernière
réponse : après un 403, « Approuver », « Refuser », la rue et l'itinéraire restaient.

## Contrat de données

`GET /api/maintenance-requests/{id}` et les listes de l'écran, inchangés.

## Direction UX / Artistique

Rien de neuf à l'écran.

## Contraintes strictes (métier)

- Les gestes ne naissent que des drapeaux de la fiche, l'adresse que de son bloc `access`.
- Une panne ne retire rien (TCK-3160).

## Delta à produire

- [x] Une lecture de la fiche propre aux cartes : `undefined` après un 403 ou un 404, et les listes relues une fois.
- [x] La décision du devis, la carte du bailleur, « À accepter » et le passage du prestataire l'emploient.
- [x] Tests : `fiche-refusee.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Fiche en 403 ou 404 : ni « Approuver », ni « Refuser », ni PDF du devis.
- [x] AC2 — Fiche en 403 : ni rue ni itinéraire chez le prestataire, même si la liste rend encore la ligne.
- [x] AC3 — La liste est relue, sans boucle, et la ligne en sort.
- [x] AC4 — Fiche en 503 : rien ne bouge, aucune liste n'est relue.

## Hors périmètre

- La fiche en échec dès son premier chargement (angle 269).
- `AccueilDuPrestataire` a la même lecture (`useFicheDuCreneau` : adresse et téléphone) ; il n'est pas dans la piste.

## Notes d'implémentation

- Avant correctif : 6 rouges sur 7.
- Ablations : toute erreur retire la fiche → 1 rouge ; formulaire « Je refuse » non lié à `can_decline` → 1 rouge.
  Ce formulaire, une fois ouvert, ne dépendait plus d'aucun drapeau.
