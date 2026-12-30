---
id: TCK-4020
title: "La précision d'un retrait décidé par la plateforme reste à la console"
status: done
phase: P2
family: applicatif
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-4018]
blocks: []
spec_refs:
  features:
    - "docs/features.md#26-audit--traçabilité"
  models:
    - "docs/models-spec.md#3-property"
  adr:
    - "docs/adr/0044-donnees-personnelles-chiffrement-journal-d-agence-registre-des-droits.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-348--ce-que-lécran-dit--journalisé--ou--enregistré--et-ce-que-le-journal-rend"
tags: [back, front, moderation, rgpd, pistes]
---

## Objectif utilisateur

Le bailleur et l'agence savent pourquoi une annonce est retirée ; l'opérateur peut noter un soupçon sans l'envoyer à la personne visée.

## Contexte

Réf : **P348.01** du fichier de pistes. Sous le champ « Précision », l'écran dit « Gardée au journal ; l'agence en reçoit le motif, pas la précision ». L'avis, la fiche et le journal la portaient.

## Décision du porteur

> ADR-0044, amendement du 2026-12-26 sur le journal, point 1 : quand la plateforme masque ou retire un bien (retrait, signalement, doublon), le bailleur et l'agence ne reçoivent que le motif choisi dans la liste, traduit ; la précision libre n'est ni dans leur avis, ni dans la fiche du bien, ni dans leur journal ou son export ; la fiche la retient aussi pour un bien déjà retiré, par la lecture, sans réécrire de donnée ; sans motif de la liste, l'avis et le bandeau disent le retrait sans motif ; la console lit toujours la précision ; le motif d'un refus ou d'une demande de correction (`reject()`), écrit pour l'auteur du bien, ne change pas ; tests, sur les quatre voies : la chaîne de la précision absente de l'avis du bailleur, de celui de l'administrateur, de la fiche, du journal et de l'export de l'agence, présente dans la console ; bien déjà retiré avec une précision → absente de la fiche ; bien refusé → motif lu comme avant ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- Avis `moderation.property_hidden` et `moderation.property_removed` : plus de paramètre `reason` ; sans `reason_code`, le texte `body_unnamed`.
- `GET /api/properties/{id}` : `rejection_reason` nul sous le verrou ; `platform_hold: {reason_code} | null`.
- `GET /api/admin/properties/{id}` : `hold.reason` inchangé.

## Contraintes strictes

- Aucune donnée n'est réécrite : la colonne garde la précision, que la console lit.
- Le motif d'un refus (`reject()`) reste servi à l'auteur, même écrit après un verrou.

## Delta à produire

- `Property::motifDeRefusPourLAgence()`, lue par `PropertyResource`.
- `PropertyModerationService::notifyOutcome()` sans la précision.
- `LectureDeLAgence` : l'avant/après d'un bien sans `rejection_reason`.
- Bandeau du bien : « Annonce retirée du site par la plateforme », et le motif traduit.
- Tests : `PrecisionDUnRetraitTest`, `PropertyModerationBanner.test.tsx`.

## Critères d'acceptation

- [x] Sur les quatre voies, la précision est absente de l'avis du bailleur, de celui de l'administrateur, de la fiche, du journal et de son export ; présente dans la console.
- [x] Bien déjà retiré avec une précision → absente de la fiche.
- [x] Sans motif de la liste → avis et bandeau sans motif, sans « — ».
- [x] Bien refusé → motif lu comme avant.

## Hors périmètre

- Les avis déjà envoyés.

## Notes d'implémentation

- Verrou et refus partagent la colonne `rejection_reason`. Ce qui les sépare : `rejected_at` postérieur à `platform_hold_at` est un refus écrit après le verrou.
- L'avant/après d'une ligne `updated` d'un bien ne porte plus le motif, y compris celui d'un refus : il se lit sur la ligne `property.rejected`.
- Un membre peut renvoyer un bien verrouillé : sa ligne portait la précision dans `old`. Un test le tient.
