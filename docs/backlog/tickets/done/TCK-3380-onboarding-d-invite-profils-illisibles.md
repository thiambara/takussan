---
id: TCK-3380
title: "L'entrée d'un invité dont les profils ne se lisent pas le dit, au lieu de partir sur /app"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-286--pages-serveur-qui-avalent-une-lecture-en-échec"
tags: [front, resilience, pistes]
---

## Objectif utilisateur

L'invité (agent, bailleur ou prestataire) qui ouvre son lien pendant une panne voit l'échec et réessaie, sans perdre son assistant d'entrée.

## Contexte

Réf : **P286.01** du fichier de pistes. Les trois pages d'entrée faisaient `if (!profilesRes.ok) redirect('/app')` : une panne recevait la réponse de « rien à compléter ». Pour le prestataire, l'intervention jointe à l'invitation restait sans personne.

## Contrat de données

Aucun changement d'API.

## Contraintes strictes (métier)

- `/app` reste la réponse d'une lecture réussie sans profil à compléter (TCK-589).
- Textes communs existants seulement (`common.status.error`, `common.actions.retry`).

## Delta à produire

- [x] `EchecDuRendu` (`components/feedback`) : l'échec d'une lecture de la page serveur, « Réessayer » relit la page.
- [x] Les trois pages restent sur leur URL quand les profils ne se lisent pas.
- [x] `getMyProfilesAction` rend le `status` du refus : un 401 sort par `/api/auth/session-expired`.

## Critères d'acceptation

- [x] AC1 — Profils en 500, pour les trois pages : aucune redirection, une alerte, et « Réessayer » relit la page.
- [x] AC2 — Profils en 401 : la sortie de session.
- [x] AC3 — Rien à compléter : toujours `/app`.

## Hors périmètre

- `/onboarding/intention` et `/onboarding/host` : P286.03.

## Notes d'implémentation

- Le 401 n'était pas dans la piste. Sans lui, une session fermée aurait montré un « Réessayer » sans effet, alors qu'elle sortait jusque-là par `/app`.
- Ablation : les trois pages remises à leur version d'avant, les six cas neufs rougissent (`NEXT_REDIRECT:/app`).
