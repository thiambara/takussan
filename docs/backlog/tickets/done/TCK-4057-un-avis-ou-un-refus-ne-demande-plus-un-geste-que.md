---
id: TCK-4057
title: "Un avis ou un refus ne demande plus un geste que son lecteur ne peut pas faire"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md"
  adr:
    - "docs/adr/0098-le-locataire-signe-l-etat-des-lieux-sur-place-par-code-sms.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-357--consignes-qui-demandent-un-geste-impossible"
tags: [api, textes, notifications, pistes]
---

## Objectif utilisateur

Quand l'application dit quoi faire, la personne qui lit peut vraiment le faire.

## Contexte

Réf : **P357.01**, **P357.02**, **P357.03** du fichier de pistes. Trois textes envoyaient vers un geste fermé à leur lecteur, ou qui n'existe pas.

## Décision du porteur (déléguée)

> Le droit de publier est jugé à l'approbation, dans l'agence du bien.
>
> Le bailleur sans compte garde son texte : l'agence peut signer pour lui.

## Contraintes strictes (métier)

- Aucun droit ne change : seuls les textes et le choix du texte.
- Un avis déjà en file garde son texte.

## Delta à produire

- [x] `property.approved_offline_owner` : l'avis à un propriétaire qui ne peut pas publier.
- [x] `lease.renewal_overlaps_paid_schedule` : ne parle plus de remboursement.
- [x] `inventory_signature.tenant_without_account` : locataire sans compte, à inviter.

## Critères d'acceptation

- [x] AC1 — Bien approuvé hors ligne : le bailleur lit que l'agence publie ; l'agent lit qu'il reste à publier.
- [x] AC2 — Échéance réglée dans le chevauchement → 409, sans « remboursez ».
- [x] AC3 — Locataire sans compte → 422 `tenant_without_account` ; compte sans numéro vérifié → `tenant_without_phone`.

## Hors périmètre

- Un brouillon de bail portant une échéance (« Annulez ou remboursez-la d'abord ») : plus aucun chemin ne pose d'échéance sur un brouillon.
