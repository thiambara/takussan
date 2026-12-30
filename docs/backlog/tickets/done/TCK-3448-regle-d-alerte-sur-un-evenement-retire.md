---
id: TCK-3448
title: "Règles d'alerte : un événement sorti du catalogue se dit, et son test est refusé"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#59-alertrule-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md"
tags: [back, front, super-admin, alertes, pistes]
---

## Objectif utilisateur

L'opérateur voit qu'une règle d'alerte ne sonnera plus, au lieu de la croire active sur la foi d'un test réussi.

## Contexte

Réf : **P292.05** du fichier de pistes (angle 292). `AlertRuleService::dispatchForActivity` ignore un événement hors d'`AlertableEvents` ; `test` ne le vérifiait pas, et la liste rangeait la règle sous « Sécurité ».

### Décision du porteur (déléguée)

> la console dit qu'une règle d'alerte vise un événement sorti du catalogue : l'API rend pour chaque règle un drapeau `event_known`, calculé par `AlertableEvents::has` ; quand il est faux, la liste écrit « Événement retiré : cette règle ne sonnera plus. » à la place de la famille, et le téléphone le dit aussi ; « Tester » et « Envoyer un test à ces destinataires » ne sont plus proposés pour cette règle, et l'API refuse le test par un 422 `alert_rule.event_unknown` traduit ; couper la règle, la supprimer, ou la modifier en choisissant un événement du catalogue restent possibles ; aucune règle n'est modifiée d'office ; reste : la garde qui exige une migration des règles quand un événement quitte `AlertableEvents`

## Reste à faire

- la garde qui exige une migration des règles quand un événement quitte `AlertableEvents`

## Delta à produire

- [x] `AlertRuleService` : `event_known` dans chaque règle rendue ; test refusé hors catalogue.
- [x] `errors.alert_rule.event_unknown` dans les trois langues (texte français en wolof, en pause).
- [x] Écran : mention dans la table, au téléphone et dans le dialogue ; les deux gestes de test retirés pour cette règle.
- [x] Tests dans `AlertRuleTest` et `alertes.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Règle hors catalogue : `event_known: false`, toujours active ; règle connue : `true`.
- [x] AC2 — Test d'une règle hors catalogue : 422 `alert_rule.event_unknown`, aucun envoi ; règle connue : 200.
- [x] AC3 — Couper, supprimer, choisir un événement du catalogue : acceptés ; la règle réparée se teste.
- [x] AC4 — À l'écran : la mention à la place de la famille, et au téléphone ; aucun geste de test.

## Hors périmètre

- La garde ci-dessus, et tout report des canaux d'un événement renommé.

## Notes d'implémentation

- Le dialogue envoie toujours `event` : tant que l'événement retiré y reste choisi, « Enregistrer » est éteint, sinon l'API rendrait un 422 de validation. La mention y dit pourquoi.
- Dans le dialogue, le test porte sur la règle enregistrée : le geste reste absent après le choix d'un nouvel événement, jusqu'à l'enregistrement.
- Ablation : refus de l'API retiré, `AlertRuleTest` rougit ; « Tester », blocage d'« Enregistrer », « Envoyer un test » et mention au téléphone remis un à un comme avant, un test d'écran rougit chaque fois.
