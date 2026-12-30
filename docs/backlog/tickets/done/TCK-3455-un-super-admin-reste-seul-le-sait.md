---
id: TCK-3455
title: "Un super-admin resté seul le sait : au départ de l'autre, sur le reversement, et l'autre est averti à la clôture"
status: done
phase: P2
family: full
estimate: M
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3043, TCK-3044, TCK-3081]
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#28-payout-"
  adr:
    - "docs/adr/0039-les-sorties-d-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-293--contrôles-à-deux-personnes-quand-lune-des-deux-nest-plus-là"
tags: [api, web, console, payouts, notifications, pistes]
---

## Objectif utilisateur

Un super-administrateur qui reste seul apprend, avant de confirmer, que ses clôtures n'auront plus d'approbateur ; il lit la sortie sur le reversement bloqué. Quand il y a une seconde personne, elle est avertie de la clôture.

## Contexte

Réf : **P293.08** du fichier de pistes. La règle des deux personnes tient ; rien ne disait qu'il n'y en avait plus qu'une.

## Décision du porteur

> en trois temps, sans rien refuser de neuf : 1) à la confirmation du retrait ou de la baisse de niveau qui laisse un seul super-admin, « Vous serez le seul super-administrateur : aucun reversement que vous aurez clôturé ne pourra être approuvé. », avec le nombre de reversements à approuver ; 2) sur la page des reversements de la plateforme, quand aucune autre personne ne peut approuver, le dire et citer la sortie (coopter un second super-administrateur), au lieu de « une autre personne doit approuver » ; 3) à la clôture, un avis aux autres super-admins qui peuvent approuver ; la règle des deux personnes ne change pas ; tests : passage de deux à un → avertissement et compte, de trois à deux → rien ; clôture → un avis à l'autre, aucun à l'auteur ; ADR-0039 amendé

L'amendement de l'ADR-0039 est déjà écrit (2026-12-24, point 2).

## Contraintes strictes (métier)

- Rien n'est refusé de neuf, et `PlatformPayoutService::mayHold` reste l'unique règle.
- Un compte qui n'ouvre plus de session (`User::canOpenSession`) ne compte pas comme seconde personne.

## Delta à produire

- [x] `GET /api/admin/super-admins` : `leaves_you_sole_super_admin` (`{payouts_to_approve}` ou `null`) par ligne ; la phrase dans « Retirer » et « Changer le niveau ».
- [x] `GET /api/admin/payouts/{id}` : `no_approver_left` ; la phrase qui cite la sortie, au téléphone aussi.
- [x] Code `platform_payout.awaiting_approval`, cible `/super-admin/payouts`, envoyé à la clôture d'une agence comme à la clôture globale.

## Critères d'acceptation

- [x] AC1 — De deux à un : l'avertissement et le compte (zéro compris) ; de trois à deux : rien ; rien sur une ligne `support` ni sur la sienne.
- [x] AC2 — Aucun autre super-admin ne peut approuver (seul, compte bloqué, membre ou fondateur de l'agence) : la phrase cite la cooptation, « Approuver » n'est pas rendu, « Annuler » reste.
- [x] AC3 — Une clôture : un avis par personne qui peut approuver, avec le nombre qu'elle peut approuver ; aucun à l'auteur ni à un compte bloqué ; une clôture vide se tait.

## Hors périmètre

- La règle des deux personnes, et la demande de réapprobation des reversements déjà en attente quand un second super-admin est coopté.
- Le geste « payer » (`segregation.pay`) : la décision ne porte que sur l'approbation.

## Notes d'implémentation

- La console charge l'agence d'un reversement sans `primary_admin_id`, que `mayHold` lit : le jugement relit l'agence, sinon le fondateur passerait pour un approbateur (ablation à l'appui).
- `no_approver_left` n'est servi que par le détail et les gestes, jamais par la liste : il coûte une lecture par super-admin.
- Les clés `wo` neuves portent le texte français.
- Ablations, un rouge au moins chacune : session, règle du geste, agence relue, statut en attente, compte bloqué et « un seul autre » à l'index, avis de la clôture globale, phrase du panneau, du téléphone et du retrait.
