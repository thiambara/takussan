---
id: TCK-4067
title: "Un accord porte la version que la personne a lue"
status: done
phase: P1
family: full
estimate: L
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md"
  adr:
    - "docs/adr/0153-une-ecriture-sur-une-lecture-perimee.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-367--un-accord-donné-sans-dire-quelle-version-a-été-lue"
tags: [api, front, signature, maintenance, visites, pistes]
---

## Objectif utilisateur

Personne ne signe, n'approuve ni ne confirme un texte, un montant ou une heure qui a changé depuis sa lecture.

## Contexte

Réf : **P367.01**, **P367.02**, **P367.03**, **P367.04**, **P367.05**, **P367.06** du fichier de pistes. Les gestes d'accord s'appliquaient à l'état en base au moment du clic, sans dire ce que l'écran montrait.

## Décision du porteur (déléguée)

> Une version absente est acceptée sans comparaison, pour ne pas bloquer une application déjà ouverte.
>
> Le devis et la facture ont une empreinte calculée sur ce que l'écran montre, sans colonne nouvelle.
>
> « J'accepte » une intervention compare la date de passage lue, ce qui ferme le reste de P354.02.

## Contraintes strictes (métier)

- ADR-0153 : la version lue se compare sous le verrou, jamais avant.
- Une version absente n'est pas comparée : les écrans déjà ouverts continuent de fonctionner.
- Aucun nouvel écran : le refus relit et laisse la personne décider.

## Delta à produire

- [x] API : `App\Support\VersionLue`, `expected_version` sur l'état des lieux, le bail, le devis et la facture du prestataire ; `expected_scheduled_at` sur la visite (seule, en lot, par lien) et sur l'acceptation d'une intervention.
- [x] Refus 409 `common.changed_since_read` et `visit.schedule_changed_since_read`.
- [x] Front : `useVersionLue` et les composants qui portent ces gestes.

## Critères d'acceptation

- [x] AC1 — Pièce modifiée depuis la lecture → 409, rien n'est écrit, l'écran relit.
- [x] AC2 — Pièce inchangée → l'accord passe.
- [x] AC3 — Visite déplacée dans un lot → elle seule est refusée.
- [x] AC4 — Sans version envoyée → comportement d'avant.

## Hors périmètre

- Listes remplacées en entier (angle 330) et courses entre deux gestes (angle 211).
