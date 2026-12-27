---
id: TCK-3862
title: "Un geste réussi périme la page d'où l'on vient"
status: done
phase: P2
family: bug
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#25-reporting--tableaux-de-bord"
    - "docs/features.md#13-réservations-courte-durée--visites"
    - "docs/features.md#18-maintenance--interventions"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-322--page-de-lespace-restaurée-par-précédent-après-un-geste-fait-sur-la-page-suivante"
tags: [front, navigation, cache, pistes]
---

## Objectif utilisateur

De retour en arrière après un geste, l'utilisateur lit l'état d'après ce geste, sans recharger.

## Contexte

Réf : **P322.01, P322.02, P322.03, P322.04, P322.07**. Même cause : au retour, Next rend la page serveur gardée en mémoire sans regarder son âge ; seul `router.refresh()` (ou une action qui revalide) la périme. Aucun de ces gestes ne l'appelait.

## Delta à produire

- [x] P322.01 — loyer encaissé sur la fiche du bail.
- [x] P322.02 — visite : confirmer, terminer, absent, annuler, replanifier, prendre en charge, attribuer.
- [x] P322.03 — client : annuler, proposer un autre créneau, sur la fiche et dans « Mes visites ».
- [x] P322.04 — réservation : accepter, refuser, annuler (fiche et « Mes réservations ») ; réponse à un avis.
- [x] P322.07 — bail activé (papier ou seconde signature) ; intervention changée de statut ou terminée ; reversement versé, annulé, approuvé ou échoué depuis sa fiche, refusé depuis la file ; document supprimé ; pièces envoyées.
- [x] Tests : chaque geste, réussi puis refusé.

## Critères d'acceptation

- [x] AC1 — Geste réussi : `refresh` appelé une fois.
- [x] AC2 — Geste refusé par l'API : `refresh` jamais appelé.
- [x] AC3 — Geste qui quitte la page (visite annulée, document supprimé) : la relecture vient après le départ.

## Hors périmètre

- La règle commune à toute écriture de `/app` : P322.08 (ADR-0149), qui demande une preuve au navigateur.
- Les gestes que ces entrées ne citent pas, que P322.08 couvrira : cartes du fil, « Visites par le temps », compte rendu de visite, contre-offre.

## Notes d'implémentation

- L'ordre compte : une navigation abandonne une relecture encore en cours (`app-router-instance.js`), d'où `push` puis `refresh`.
- Aucun texte ni montant touché. Le parcours n'a pas été rejoué dans un navigateur : la mesure du retour est celle de l'exploration, le test garde l'appel.
- Les composants lisent `useRouter` : les tests qui les rendent sans l'avoir doublé échouent au montage, d'où les lignes `vi.mock('next/navigation', …)` ajoutées.
- Ablation : voir les lignes `Mesure` des entrées.
