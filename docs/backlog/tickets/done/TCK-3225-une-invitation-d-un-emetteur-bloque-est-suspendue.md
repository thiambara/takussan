---
id: TCK-3225
title: "L'invitation dont l'émetteur est bloqué est suspendue : ni rappel, ni acceptation, jusqu'à son rétablissement"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-3223]
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#48-invitation-"
    - "docs/models-spec.md#1-user"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-263--compte-bloqué-ou-supprimé-hors-session"
tags: [api, web, invitations, comptes, securite, pistes]
---

## Contexte

Réf : **P263.04** du fichier de pistes, `validé` par le porteur le 2026-12-23. Critère accordé : V2.

Bloquer un compte ne touchait pas aux invitations qu'il avait émises : le rappel partait, et l'invité devenait agent actif
de l'agence.

## Décision du porteur

une invitation dont l'émetteur est bloqué est suspendue : ni rappel, ni acceptation, avec un code propre ; elle resert s'il est rétabli avant l'échéance, et un autre administrateur peut la révoquer et réinviter ; test : émetteur bloqué, rétabli, et témoin actif

## Delta à produire

- [x] `Invitation::estSuspendue()` : l'émetteur est `blocked`. Lu, jamais écrit sur la ligne.
- [x] `lookupActiveInvitation` rend 410 `invitation.token_suspended` : aperçu, acceptation (avec ou sans compte, par
  code) et demande de nouveau lien.
- [x] `remindPending` l'écarte ; `DeferredSmsGuard` retient le SMS de la nuit.
- [x] Relance et nouveau lien à partager : 409 `invitation.suspended`, qui dit d'annuler et de réinviter.
- [x] Page de l'invité : un état « suspendue », sans la raison.

## Critères d'acceptation

- [x] AC1 — Émetteur bloqué → aperçu, acceptation et demande de nouveau lien rendent 410 `invitation.token_suspended`,
  aucun compte créé, la ligne reste `sent`.
- [x] AC2 — Émetteur bloqué → aucun rappel ; l'invitation d'un collègue actif est rappelée et s'accepte.
- [x] AC3 — Émetteur rétabli avant l'échéance → l'invitation s'accepte, et le rappel part.
- [x] AC4 — Un autre administrateur ne la relance pas (409), la révoque, réinvite, et la nouvelle s'accepte.

## Hors périmètre

- L'émetteur parti de l'agence ou au compte effacé : la décision ne vise que le compte bloqué.
- Signaler la suspension dans la liste des invitations de l'équipe : l'agence l'apprend au refus de la relance.

## Notes d'implémentation

- La suspension se juge APRÈS le statut, l'échéance et l'agence : une invitation expirée ou révoquée garde son état.
- La relance est refusée plutôt que permise : elle enverrait un lien qui rend 410, puisque `invited_by` ne change pas.
- Deux codes, parce que deux lecteurs : l'invité ne peut que demander une autre invitation, l'agence peut agir.
- Rouge avant correctif : 4 cas, le témoin actif passait. Ablations, une par une, chacune rouge sur son cas :
  l'acceptation, le rappel, la relance, le lien à partager, la garde de nuit.
