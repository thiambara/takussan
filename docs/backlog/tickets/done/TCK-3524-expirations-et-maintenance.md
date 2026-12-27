---
id: TCK-3524
title: "Une demande de réservation et une invitation n'expirent pas pendant une maintenance, et son temps leur est rendu"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3482]
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#60-maintenancewindow-"
  adr:
    - "docs/adr/0147-une-fenetre-de-maintenance-ne-fait-perdre-ni-delai-ni-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-294--ce-qui-continue-pendant-une-fenêtre-de-maintenance"
tags: [back, reservations, invitations, maintenance, pistes, adr-0147]
---

## Objectif utilisateur

L'agence et l'invité à qui la plateforme a refusé de répondre pendant une maintenance le peuvent encore à la réouverture.

## Contexte

Réf : **P294.06** du fichier de pistes, `validé`. Critère accordé : V7 (délai rendu après une fenêtre). ADR-0147, points 1 et 2. `TempsDeMaintenance` (TCK-3482) porte déjà le calcul ; ce ticket y branche les réservations et les invitations.

## Décision du porteur

> rien n'expire pendant une fenêtre `read_only` ou `down`, et toute échéance tombée pendant elle est repoussée de sa durée réelle (jusqu'à `cancelled_at` si elle est levée plus tôt), calculée en un seul endroit que lisent `responseDeadline`, `InvitationService` et les tâches ; demandes de réservation et invitations ; une invitation révoquée le reste ; tests, par mode : échéance passée pendant la fenêtre → confirmée ou acceptée juste après, puis expirée au nouveau terme ; spec : ADR-0147, écrite ou amendée par la session

## Delta à produire

- [x] `TempsDeMaintenance::whereEchue()` et `whereAVenir()` : la règle d'`echeanceRendue()`, en requête.
- [x] `ExpirePendingBookingsJob`, `ExpireBookings` et `invitations:expire` sautent une fenêtre ouverte, puis jugent sur le terme repoussé.
- [x] `BookingExpirationService::responseDeadline()` rend le terme repoussé.
- [x] `Invitation::terme()`, lu par l'acceptation, l'aperçu public, la ressource et le SMS retenu ; `scopePending`, `scopeExpired`, `filter[expired]` et la purge jugent de même.
- [x] Test : `ExpirationApresUneMaintenanceTest`.

## Critères d'acceptation

- [x] AC1 — Par mode, et pour les deux échéances d'une demande : échue pendant la fenêtre, elle se confirme juste après ; sans réponse, elle expire au nouveau terme.
- [x] AC2 — Par mode : l'invitation échue pendant la fenêtre s'accepte juste après ; au-delà du nouveau terme, 410 puis `expired`. Révoquée, elle le reste.
- [x] AC3 — Une fenêtre levée plus tôt ne rend que sa durée réelle ; ce qui était échu avant elle attend sa fin sans rien y gagner.
- [x] AC4 — Bandeau, fenêtre annulée avant son début ou levée avant l'échéance : inchangé.
- [x] AC5 — La requête et le calcul désignent les mêmes lignes, fenêtres enchaînées comprises.

## Hors périmètre

- L'ADR-0147 et les specs : la décision les confie à la session du porteur.
- Les contre-offres : `ExpireBookings` ne les expire plus pendant une fenêtre, mais leur validité, un jour entier, n'est pas repoussée.
- `invitations:remind` relance encore pendant une fenêtre, alors que le point 1 de l'ADR l'exclut.

## Notes d'implémentation

- Le terme d'une invitation se calcule et ne s'écrit pas : le rappel et le carnet des bailleurs relisent la date d'envoi par `expires_at` − 7 jours, qu'une échéance réécrite fausserait. D'où la forme en requête, sans laquelle « Tout effacer » supprimerait une invitation encore bonne.
- Une ligne échue et pas encore balayée coûte une requête à la lecture d'une liste. Hors d'une fenêtre, ce sont les échéances de la dernière heure.
- La boucle des intervalles vit dans `parmiLesProlonges()` : dans `whereEchue()`, `BalayagesPlanifiesIsolesTest` la prenait pour un balayage.
- Ablation : chaque tâche sans son saut, 1 rouge ; `responseDeadline` sur l'échéance d'origine, 4 ; `terme()` de même, 3 ; `whereEchue` sans les prolongées, 14 ; `whereAVenir` de même, 3 ; intervalle amputé, 1 ; SMS retenu jugé sur `expires_at`, 1.
