---
id: TCK-3875
title: "Les préférences de notification suivent aussi les rôles de locataire et de client"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#23-notifications"
  models:
    - "docs/models-spec.md#99-notificationpreference-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-335--écrans-communs-de-app-ouverts-par-un-prestataire-sans-agence-dans-son-profil"
tags: [front, notifications, prestataire, locataire, pistes]
---

## Objectif utilisateur

Un prestataire, un agent ou un bailleur qui loue aussi un logement règle les avis de loyer qu'il reçoit.

## Contexte

Réf : **P335.03** du fichier de pistes. L'écran ne montrait que les événements de la persona du profil actif (TCK-2864). Locataire et client sont des rôles dérivés, sans profil : aucun espace à choisir ne montrait leurs lignes.

## Décision du porteur

> l'écran des notifications montre les événements de la persona active et ceux des rôles dérivés du compte (`tenant` → locataire, `customer` → client), chaque événement une seule fois, comme le menu garde déjà ces rôles (ADR-0089 § 2) ; un événement qu'aucun rôle du compte ne reçoit reste absent (AC7 de TCK-2864) ; ni l'API ni les préférences enregistrées ne changent ; tests : prestataire locataire → « loyer en retard » visible et modifiable ; prestataire sans bail → absent ; agent sans bail à lui → pas de loyer dû ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- [x] `personasDuCompte` : la persona active, puis celles des rôles dérivés, sans doublon.
- [x] La page, l'écran et `vueDuCatalogue` jugent sur cette liste.
- [x] Tests : le calcul, la page et l'écran.

## Critères d'acceptation

- [x] AC1 — Prestataire avec un bail : « Loyer en retard » est visible et se modifie.
- [x] AC2 — Prestataire sans bail : aucun avis de loyer.
- [x] AC3 — Agent sans bail à lui : pas de loyer dû (`lease_payment_due` n'est qu'au locataire).
- [x] AC4 — Chaque événement paraît une seule fois.

## Hors périmètre

- L'API et les préférences enregistrées : inchangées.
- `docs/features.md` § 2.3 dit encore « les événements de la persona du profil actif » : à reprendre par `/sync-specs`.

## Notes d'implémentation

- Aucun texte neuf.
- Tout compte est client : un agent voit donc aussi les lignes des favoris et des recherches, qu'il reçoit déjà.
- Ablation (rôles dérivés retirés du calcul) : 6 rouges sur 45.
