---
id: TCK-4064
title: "Aucun écran ne mène à la page publique d'un bien retiré"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#111-avis--réputation"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-364--liens-vers-la-page-publique-dun-bien-retiré"
tags: [api, front, biens, messagerie, avis, pistes]
---

## Objectif utilisateur

Un lien vers la page publique d'un bien ne s'offre que si cette page s'ouvre.

## Contexte

Réf : **P364.01**, **P364.02**, **P364.03**, **P364.04**, **P364.05** du fichier de pistes. Huit liens menaient à une page introuvable pour un bien privé ou archivé, et l'invitation à noter à une page sans formulaire pour un bien loué.

## Décision du porteur (déléguée)

> Le titre et la photo restent lisibles : seul le lien part.

## Contraintes strictes (métier)

- Une seule règle, celle de la page elle-même : `EtatPublicDuBien`.
- Une requête par page de liste, quel que soit le nombre de biens.

## Delta à produire

- [x] `EtatPublicDuBien::marquer()` et `has_public_page` sur le fil, son contexte, l'avis de l'auteur, l'état des lieux et la fiche du bien.
- [x] `LeaveReviewCta` ouvre « Mes avis », onglet « À laisser ».
- [x] Messagerie, avis publiés, état des lieux : pas de lien si faux ; boîte des demandes : fiche de gestion.

## Critères d'acceptation

- [x] AC1 — Disponible, vendu ou indisponible mais encore annoncé → vrai ; archivé, privé ou brouillon → faux, comme `/api/public/properties/{slug}/status`.
- [x] AC2 — Deux biens marqués → une requête.
- [x] AC3 — Faux → aucun lien vers la page publique, le titre reste.

## Hors périmètre

- Les liens des e-mails déjà envoyés.
