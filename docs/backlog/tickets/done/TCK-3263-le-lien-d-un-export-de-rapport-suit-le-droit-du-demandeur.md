---
id: TCK-3263
title: "Le lien d'un export de rapport se ferme quand le demandeur perd son droit"
status: done
phase: P1
family: back
estimate: XS
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#25-reporting--tableaux-de-bord"
  models:
    - "docs/models-spec.md#51-platformprofile-"
  adr:
    - "docs/adr/0047-niveaux-d-operateur-plateforme.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-263--compte-bloqué-ou-supprimé-hors-session"
tags: [back, super-admin, exports, pistes]
---

## Objectif utilisateur

Un opérateur retiré ou bloqué n'ouvre plus les rapports de la plateforme par un ancien courriel.

## Contexte

Réf : **P263.07** du fichier de pistes. Le lien signé restait valable jusqu'à 7 jours : le contrôleur vérifiait que le
demandeur existe, pas qu'il est actif ni encore opérateur.

## Décision du porteur

> le lien d'un export de rapport ne sert le fichier que si le demandeur est actif et détient encore le geste qui permet l'export (`ReportsView`), 404 sinon ; les niveaux `support` et `viewer` en poste gardent donc le téléchargement de leur propre export ; la trace du résumé du lundi ne s'écrit plus pour un compte non joignable, avec P263.03 ; tests : super-admin et `viewer` en poste → 200, retiré → 404, bloqué → 404, bailleur bloqué → aucune ligne `owner_weekly_digests`

## Delta à produire

- [x] `ReportExportDownloadController` relit le demandeur : actif, et détenteur de `platform.reports.view`.
- [x] Six cas dans `ReportExportDownloadTest`.

## Critères d'acceptation

- [x] AC1 — Super-admin, `support` et `viewer` en poste : 200.
- [x] AC2 — Super-admin ou `viewer` retiré, super-admin bloqué : 404.
- [x] AC3 — Bailleur bloqué : aucune ligne `owner_weekly_digests`. Déjà livré par TCK-3169 (P263.03) et gardé par
  `ResumeDuLundiTest`, rejoué vert.

## Hors périmètre

- Le lien d'export d'audit (P63.01) n'est pas touché.

## Notes d'implémentation

- Deux ablations rouges : sans le statut (le bloqué passe), sans le geste (le retiré passe).
