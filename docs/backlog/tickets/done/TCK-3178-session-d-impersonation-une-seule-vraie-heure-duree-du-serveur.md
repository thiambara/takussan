---
id: TCK-3178
title: "Une session d'impersonation par opérateur, fermée à sa vraie heure, comptée par le serveur"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#83-impersonationsession-"
  adr:
    - "docs/adr/0055-impersonation-en-lecture-seule-sans-jeton-dans-la-page.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-254--console-super-admin-refondue-et-impersonation"
tags: [impersonation, concurrence, pistes]
---

## Objectif utilisateur

Le journal et l'avis à la cible disent quand et pourquoi une consultation a fini, et un geste répété n'annonce rien deux fois.

## Contexte

Réf : **P254.06** du fichier de pistes.

**Décision du porteur** : « (1) bloquer un compte déjà bloqué rend 422, sous verrou, sans activité ni avis ; (2) une session dont le jeton est révoqué se ferme aussitôt, à sa vraie heure et avec sa propre cause ; (3) une seule session ouverte par opérateur, sa ligne verrouillée à l'ouverture ; (4) la bannière compte la durée restante rendue par le serveur, jamais l'heure du poste (ADR-0055, amendement du 2026-12-23) »

## Contrat de données

- `GET /api/impersonation/current` : `remaining_seconds` (entier, jamais négatif), en plus d'`expires_at`.
- `POST /api/admin/users/{user}/block` : 422 `user.already_blocked` sur un compte déjà bloqué.
- `impersonation_sessions.end_reason` : `token_revoked`, valeur neuve d'une colonne texte. Aucune migration.

## Contraintes strictes (métier)

- L'avis de fin ne part qu'une fois la fermeture validée en base.
- Le compte de jetons révoqués rendu à la console ne change pas : le jeton d'impersonation y reste compté.

## Delta à produire

- [x] `block` juge et écrit sur la ligne verrouillée.
- [x] `AccountTokenRevoker` ferme les sessions des jetons visés avant de les supprimer.
- [x] `start` verrouille l'opérateur et la cible, ferme les sessions précédentes et ouvre la nouvelle dans une transaction.
- [x] La bannière compte `remaining_seconds`.

## Critères d'acceptation

- [x] AC1 — Bloquer un compte déjà bloqué, à froid ou dans la course : 422, ni activité ni avis.
- [x] AC2 — Révoquer un ou tous les jetons de la cible à la 3e minute : session finie à cette heure, `token_revoked`, un seul avis.
- [x] AC3 — Une révocation annulée ne ferme rien et n'annonce rien.
- [x] AC4 — L'ouverture verrouille, puis lit les sessions, puis crée, dans une même transaction.
- [x] AC5 — Un poste en avance de vingt minutes garde sa session ouverte ; la fin suit la durée du serveur.

## Hors périmètre

- Une course jouée à deux processus : le test juge l'ordre des requêtes et la transaction.
- Le délai d'une minute au plus avant que l'écran apprenne une fermeture faite ailleurs.

## Notes d'implémentation

- L'ordre compte : supprimer le jeton détache la session (`nullOnDelete`), qu'on ne retrouve plus ensuite. Dans `block`,
  `closeForTarget` passe avant la révocation, pour garder la cause `target_blocked`.
- Deux lignes d'utilisateurs verrouillées par ordre d'identifiant : l'ouverture ne croise pas le blocage de la cible.
- Une relecture qui rend 0 seconde pendant la fermeture relançait la minuterie, donc un second `stop` : la bannière ne
  lance la fermeture qu'une fois.
- Ablations, une rouge chacune : fermeture par jeton, verrou, `afterCommit`, condition de `block`, cause de la cible.
- `errors.user.already_blocked` est en français dans `lang/wo`, à traduire.
