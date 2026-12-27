---
id: TCK-4058
title: "Une caution, des charges, une régularisation ou une pénalité ne se disent plus « loyer »"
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
    - "docs/features.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-358--les-échéances-qui-ne-sont-pas-des-loyers"
tags: [api, front, paiements, notifications, pistes]
---

## Objectif utilisateur

Chaque échéance d'un bail est nommée pour ce qu'elle est, et compte dans ce que le locataire doit.

## Contexte

Réf : **P358.01**, **P358.02**, **P358.03**, **P358.04**, **P358.05**, **P358.06** du fichier de pistes. Les relances, avis, messages et cartes avaient été écrits pour le loyer, puis servis à toute ligne d'un bail.

## Contraintes strictes (métier)

- Le texte d'un loyer seul ou d'un loyer et ses charges ne change pas.
- La caution non versée reste hors du total du locataire.

## Delta à produire

- [x] Relances : le loyer et ses charges ensemble, chaque autre échéance à part et nommée.
- [x] `NotificationCode::natureDe()` porte la nature dans les avis, les remboursements et le fil du bail.
- [x] `TenantRentSummary` compte la régularisation et la pénalité posée à la main.
- [x] Historique, derniers paiements, page de retour et dialogue de reversement nomment la nature de la ligne.

## Critères d'acceptation

- [x] AC1 — Loyer et régularisation du même jour → deux relances, chacune à son montant.
- [x] AC2 — Caution remboursée → l'avis ne parle pas de loyer.
- [x] AC3 — Régularisation due → le locataire n'est plus « à jour ».

## Hors périmètre

- La caution d'un achat se lit encore « Caution » dans l'historique de l'acheteur.
- Les titres « Votre quittance » des avis de paiement.
