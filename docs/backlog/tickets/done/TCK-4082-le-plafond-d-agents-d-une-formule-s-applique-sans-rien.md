---
id: TCK-4082
title: "Le plafond d'agents d'une formule s'applique, sans rien retirer à personne"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-382--gardes-et-codes-de-refus-que-rien-nappelle"
tags: [api, formules, equipe, pistes]
---

## Objectif utilisateur

La limite d'agents affichée par la formule est celle que l'API applique.

## Contexte

Réf : **P382.01**, **P382.02** du fichier de pistes. La garde existait sans appelant : l'écran disait « 2 sur 2 » et l'agence ajoutait toujours.

## Décision du porteur (déléguée)

> Un agent suspendu libère sa place ; le réactiver en reprend une.
>
> Une invitation d'agent ouverte et non expirée compte au moment d'inviter.

## Contraintes strictes (métier)

- Refuser l'ajout, jamais retirer un agent en place.
- Une formule sans plafond ne refuse rien.

## Delta à produire

- [x] `QuotaResolver::assertCanAddAgent` et `assertCanInviteAgent`, sous verrou de l'agence, appelés par les cinq chemins d'ajout.
- [x] Codes de refus morts retirés des trois langues, garde `CodesDErreurVivantsTest`.

## Critères d'acceptation

- [x] AC1 — Plafond atteint → invitation, réactivation et changement de rôle refusés en 422.
- [x] AC2 — Invité face à une équipe pleine → 409, l'invitation reste ouverte.
- [x] AC3 — Agence au-dessus du plafond → ses agents restent.

## Hors périmètre

- La limite « Succursales » (TCK-2671).
