---
id: TCK-3367
title: "Un prestataire au compte bloqué n'est plus proposé pour une intervention"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  models:
    - "docs/models-spec.md#37-serviceproviderprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-281--écrans-de-préparation-face-à-lécriture-qui-les-suit"
tags: [interventions, prestataires, back, front, pistes]
---

## Objectif utilisateur

Qui choisit un prestataire ne voit que ceux à qui l'intervention peut être confiée.

## Contexte

Réf : **P281.03** du fichier de pistes, `retenu · autonome` (A1 : TCK-2652 annonce « les assignables », TCK-1786 pose la règle du compte joignable). Bloquer un compte n'écrit que `users.status` ; la suggestion et le carnet ne lisaient que le profil et la collaboration, puis l'assignation refusait.

## Contrat de données

- `GET /api/maintenance-requests/{id}/suggested-providers` : même forme, comptes bloqués et supprimés écartés.
- `GET /api/agencies/{agency}/service-providers?filter[assignable]=1` : nouveau filtre, au nom de celui des membres (TCK-1096).

## Contraintes strictes (métier)

- Le carnet sans ce filtre, le téléphone du prestataire à relancer et la règle d'assignation ne changent pas.

## Delta à produire

- [x] `ServiceProviderProfile::scopeAssignableAt()`, lu par la suggestion et par le filtre.
- [x] Front : les deux listes où l'on choisit envoient `filter[assignable]=1`.

## Critères d'acceptation

- [x] AC1 — Compte bloqué, supprimé ou en corbeille : absent de la suggestion et du carnet assignable ; `PATCH assigned_to` → 422. Tout prestataire proposé est accepté.
- [x] AC2 — Avec un `filter[collaboration_status]` plus large, le carnet assignable ne s'élargit pas.
- [x] AC3 — « Voir tout le carnet » et le bloc « Prestataire » envoient le filtre ; « Relancer » non.

## Hors périmètre

- Dire sur le carnet qu'un compte est bloqué.

## Notes d'implémentation

- L'agence n'est connue que du contrôleur : le filtre est déclaré inerte sur le modèle et appliqué par `ServiceProviderProfileController`, comme `collaboration_status`.
- Les invitations à un prestataire inscrit ailleurs (TCK-2834) se ferment d'elles-mêmes sous un filtre qu'elles ne jugent pas.
- Ablations : condition sur le compte retirée → 1 rouge sur 8 ; filtre retiré du front → 1 rouge.
