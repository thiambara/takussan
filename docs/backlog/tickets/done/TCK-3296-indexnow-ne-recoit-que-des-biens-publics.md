---
id: TCK-3296
title: "IndexNow ne reçoit que l'adresse d'un bien en ligne, ou qui vient de cesser de l'être"
status: done
phase: P1
family: back
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-256--référencement-et-pages-de-lieu"
tags: [back, seo, indexnow, confidentialite, pistes]
---

## Objectif utilisateur

Une agence prépare, garde privée ou teste une annonce sans que son titre parte à un tiers.

## Contexte

Réf : **P256.04** du fichier de pistes. L'observateur du cache met en file la revalidation à toute modification d'un
bien, et le même job notifiait IndexNow de tous les slugs reçus. Le slug porte le titre du bien. ADR-0141 § 4 ne
demande une notification qu'« à chaque changement public d'un bien ».

## Décision du porteur

> IndexNow n'est notifié que pour un bien en ligne après l'écriture, ou qui l'était juste avant (`Property::isOnline()`), suppression et agence suspendue comprises ; la revalidation ne change pas ; tests : brouillon, bien privé et bien de test modifiés → revalidation, aucune notification ; bien en ligne dépublié → une notification

## Delta à produire

- [x] `RevalidatePublicPropertyPage` reçoit à part les slugs publics, et ne notifie que ceux-là (vide par défaut).
- [x] `PropertyPublicCacheObserver` juge le bien avant et après l'écriture ; l'adresse et les collaborations, après.
- [x] `SyncAgencyPropertiesSearchIndex` sait si l'agence était active avant l'écriture ; `AgencyObserver` le lui dit.
- [x] `PrimaryAgentDesignator` et `properties:flag-test` disent aussi quels slugs sont publics.
- [x] Tests dans `IndexNowTest` et `PrimaryAgentDesignationTest`.

## Critères d'acceptation

- [x] AC1 — Brouillon, bien privé, bien de test : prix, adresse, collaboration et suppression → revalidation, aucune notification.
- [x] AC2 — Bien en ligne dépublié ou supprimé → une notification ; les modifications suivantes, aucune.
- [x] AC3 — Agence suspendue ou supprimée → ses biens en ligne sont notifiés, les autres non ; supprimée après une suspension → rien.
- [x] AC4 — Un bien renommé : l'ancien slug ne part que s'il était public, le nouveau que s'il l'est.

## Hors périmètre

- La création d'un bien directement en ligne ne met toujours aucun job en file.
- L'envoi des pages de lieu et de l'indice des prix, qui ne passe pas par ce job.

## Notes d'implémentation

- L'état d'avant se lit dans `updating`, après `PropertyObserver` : c'est lui qui retire du public une annonce
  réécrite sous modération. Lu dans `saving`, il manque cette sortie (ablation : 1 rouge).
- Un job mis en file avant le déploiement n'a pas le champ neuf : il revalide et ne notifie rien.
- Ablations, chacune remise : le job notifie tous les slugs → 8 rouges ; l'agence supprimée toujours jugée publique →
  1 rouge ; la commande notifie tout le lot → 1 rouge ; la désignation notifie sans juger → 1 rouge.
