---
id: TCK-3482
title: "Un compte n'est plus effacé pendant une fenêtre de maintenance, et le temps perdu lui est rendu"
status: done
phase: P0
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#56-accountdeletionrequest-"
    - "docs/models-spec.md#60-maintenancewindow-"
  adr:
    - "docs/adr/0147-une-fenetre-de-maintenance-ne-fait-perdre-ni-delai-ni-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-294--ce-qui-continue-pendant-une-fenêtre-de-maintenance"
tags: [back, comptes, rgpd, maintenance, pistes, adr-0147]
---

## Objectif utilisateur

Le titulaire qui change d'avis pendant une maintenance retrouve son compte à la réouverture, et peut encore annuler.

## Contexte

Réf : **P294.02** du fichier de pistes, 🔴, `validé`. Critère accordé : V3 (effacement définitif d'un compte dont l'annulation est refusée). ADR-0147, points 1 et 2, déjà écrit par la session.

Avant correctif, dans les deux modes : annulation à 22 h 15 → 503, passage de 23 h → compte effacé.

## Décision du porteur

> aucun effacement pendant une fenêtre `read_only` ou `down` ; toute demande échue pendant elle voit `scheduled_for` repoussé de sa durée réelle, et l'annulation redevient possible jusque-là ; tests, par mode : demande échue pendant la fenêtre → compte intact, annulation 200 à la réouverture, exécution au nouveau terme ; livré avec P282.05 ; spec : ADR-0147, écrite ou amendée par la session

## Contrat de données

- `GET /api/auth/me/deletion-request`, la fiche utilisateur et le registre des demandes de la console : `scheduled_for` et `cancellable_until` rendent le terme repoussé dès la réouverture.
- `DELETE /api/auth/me/deletion-request` : admis jusqu'au terme repoussé. Son succès reste le 204 d'aujourd'hui (la décision écrit « 200 » pour « admis »).

## Delta à produire

- [x] `App\Services\Admin\TempsDeMaintenance` : fenêtre ouverte, échéance rendue. Le seul endroit où ce temps se calcule (ADR-0147, point 2).
- [x] `AccountDeletionRequest::terme()`, lu par l'annulation, les écrans et l'exécution.
- [x] `account:execute-deletions` : passage sauté pendant une fenêtre, terme repoussé écrit au passage suivant.
- [x] Test : `SuppressionPendantUneMaintenanceTest`.

## Critères d'acceptation

- [x] AC1 — En `read_only` et en `down`, une demande échue pendant la fenêtre laisse le compte intact, et s'annule à la réouverture, que la tâche soit repassée ou non.
- [x] AC2 — Sans annulation, l'effacement a lieu au nouveau terme ; deux passages ne repoussent pas deux fois.
- [x] AC3 — Une fenêtre levée plus tôt ne rend que ce qu'elle a duré ; un bandeau, une fenêtre annulée avant son début, une demande échue avant la fenêtre ne rendent rien.
- [x] AC4 — Le rappel avant suppression attend aussi la fin de la fenêtre.

## Hors périmètre

- Les demandes de réservation et les invitations (P294.06 et suivantes), qui liront le même calcul.

## Notes d'implémentation

- **Hypothèse** : le rappel J-7 attend lui aussi. L'ADR interdit de relancer pendant une fenêtre, et ce rappel invite à annuler, geste refusé.
- Le calcul est idempotent sans marque : l'échéance repoussée est toujours après la fin de la fenêtre. Seule une fenêtre finie est écrite en base ; ouverte, elle compte jusqu'à sa fin prévue, ce qui ne sert qu'à l'affichage.
- Une demande à venir ne coûte aucune requête : une liste de demandes n'en gagne que pour ses lignes échues.
- Ablation : fenêtre ignorée par la commande, 2 rouges ; annulation jugée sur la colonne, 2 ; durée non rendue, 5 ; levée anticipée ignorée, 2 ; terme non écrit, 3.
