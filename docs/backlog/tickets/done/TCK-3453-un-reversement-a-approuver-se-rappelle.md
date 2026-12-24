---
id: TCK-3453
title: "Un reversement resté trois jours à approuver se rappelle à qui peut l'approuver"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3451, TCK-2362]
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
tags: [api, payouts, notifications, pistes]
---

## Objectif utilisateur

L'approbateur, même nommé après coup, apprend qu'un reversement l'attend.

## Contexte

Réf : **P293.05** du fichier de pistes. L'avis « à approuver » ne part qu'à la création, vers les approbateurs de ce jour-là.

## Décision du porteur

> après trois jours en `awaiting_approval`, la commande quotidienne `payouts:remind-due` envoie `payout.awaiting_approval` à qui peut approuver ce jour-là, hors préparateur et bénéficiaire, une seule fois par personne et par reversement ; les personnes déjà rappelées sont gardées dans `metadata`, sous verrou, et rien n'est marqué quand il n'y a personne ; un approbateur nommé plus tard reçoit donc le sien ; qui peut approuver ne change pas ; tests : approbateur nommé après la création → un avis, un seul ; préparateur et bénéficiaire → aucun ; avant trois jours → aucun ; personne puis un approbateur nommé → un avis ; ADR-0039 amendé

L'amendement de l'ADR-0039 est déjà écrit (2026-12-24, point 1).

## Contraintes strictes (métier)

- Une seule fois par personne et par reversement ; rien n'est marqué quand il n'y a personne.
- Le jugement et le marqueur se font sur la ligne relue sous verrou (P245.01).

## Delta à produire

- [x] `payouts:remind-due` : second passage sur les reversements `awaiting_approval` créés depuis trois jours au moins, code `payout.awaiting_approval`, cible « À approuver ».
- [x] Marqueur `metadata.approval_reminded_user_ids`.

## Critères d'acceptation

- [x] AC1 — Avant trois jours, aucun avis ; à trois jours, un avis à l'approbateur, aucun au préparateur ni à un agent ; rejoué, aucun de plus.
- [x] AC2 — Un approbateur nommé ensuite reçoit un avis, un seul.
- [x] AC3 — Le seul autre approbateur est le bénéficiaire : aucun avis, `metadata` intacte ; un approbateur nommé ensuite est averti.
- [x] AC4 — Approuvé ou annulé, y compris pendant le passage, le reversement ne se rappelle plus.

## Hors périmètre

- Le libellé de la tâche dans la console (« Rappels de reversements échus »), qui ne cite pas ce second rappel.

## Notes d'implémentation

- Hypothèse : l'attente se compte depuis `created_at`. Un reversement naît `awaiting_approval` et n'y revient jamais.
- L'avis de création n'est pas compté comme un rappel : l'approbateur averti à la création reçoit aussi le rappel, une fois.
- Un reversement déjà en attente depuis plus de trois jours à la mise en service est rappelé au premier passage.
- Ablations, un rouge au moins chacune : marqueur par personne, relecture sous verrou, exclusion du préparateur et du bénéficiaire, délai, marquage sans destinataire.
