---
id: TCK-3536
title: "Un bien sous bail et encore en ligne se signale, et se passe « Loué » d'un geste"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3353, TCK-2747]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-300--un-bien-loué-par-un-bail-en-vigueur-reste--disponible--et-en-ligne"
tags: [api, front, lease, properties, pistes]
---

## Objectif utilisateur

Le personnel d'agence voit qu'un logement loué est encore en ligne, et le retire d'un geste dont il connaît les effets.

## Contexte

Réf : **P300.01** du fichier de pistes. L'activation d'un bail n'écrit que le bail : l'annonce reste publique, reçoit des visites et des candidatures, et aucun écran ne le dit. Critère accordé : V7.

## Décision du porteur

> à l'activation d'une location, hors renouvellement et hors vente, l'écran propose « Passer le bien en « Loué » » ; rien ne change sans ce geste ; le texte dit ce qu'il entraîne : l'annonce n'est plus visible, les personnes qui l'ont en favori sont prévenues, et les jours pleins restants d'une Vedette sont rendus (règle existante de l'ADR-0061 § 8, inchangée) ; tant que le bien est en ligne et sous un bail en vigueur, en cours ou à venir, la fiche et la liste du personnel le signalent et portent le même geste, ce qui couvre le bail activé par la signature du locataire ; aucun changement automatique de statut ; tests : bail activé → statut inchangé, geste offert et signalement servi ; geste fait → `rented` et signalement retiré ; renouvellement ou vente → pas de proposition ; sans le droit de changer le statut → pas de geste

## Hypothèses (mode sans humain)

- Le geste n'est offert que si l'annonce est encore en ligne (`Property::scopePublic()`) : sinon le texte du dialogue serait faux.
- Un bail en préavis compte comme en vigueur pour le signalement ; un bail dont la fin est passée, même non clos par la tâche nocturne, ne compte plus.
- Un bien en vente habité n'est pas signalé : son annonce est celle de la vente.
- Le signalement est servi au seul personnel de l'agence du bien ; le bailleur et le locataire ne le reçoivent pas.
- Le bail issu d'un renouvellement ne propose rien ; la fiche et la liste du bien, elles, signalent toujours un bien loué en ligne.
- Le wolof porte le texte français (langue en pause).

## Delta attendu

- [x] API : `occupancy.to_mark_rented` sur la fiche et la liste, `abilities.mark_property_rented` sur le bail, tous deux lus de `LoueEncoreEnLigne`.
- [x] Front : le dialogue « Passer ce bien en « Loué » ? » s'ouvre à l'activation (papier ou dernière signature), et reste offert sur la fiche du bail.
- [x] Front : signalement et même geste sur la fiche du bien, la liste Gestion (carte et tableau) et la carte Annonces.

## Critères d'acceptation

- [x] Bail activé → statut inchangé, geste offert, signalement servi.
- [x] Geste fait → `rented`, signalement retiré.
- [x] Renouvellement ou vente → pas de proposition.
- [x] Sans le droit de changer le statut → pas de geste.

## Hors périmètre

- Aucune règle de crédit, de favori ou de statut ne change (ADR-0061 § 8, TCK-3353).

## Notes d'implémentation

- Ablation API : sans la condition de renouvellement, sans `public()`, sans le droit `update`, ou avec le signalement forcé à faux, `LoueEncoreEnLigneTest` rougit à chaque fois ; remis, 15 verts.
- Ablation front : sans l'appel `onActive`, ou sans la condition `to_mark_rented`, les tests neufs rougissent.
- Piège : `Lease::ONGOING_STATUSES` porte des chaînes ; `in_array($bail->status, …, true)` est toujours faux.
- Les textes vivent dans l'espace `bienLoue`, servi aussi à la fiche du bail sans y charger `propertyDashboard`.
