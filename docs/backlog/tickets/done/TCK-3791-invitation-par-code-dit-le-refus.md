---
id: TCK-3791
title: "Accepter une invitation par code : chaque refus dit sa raison, et un membre peut se connecter"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#onboarding-parcours"
  models:
    - "docs/models-spec.md#48-invitation-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-329--refus-à-code-de-lapi-ramenés-à-une-phrase-générique-sur-les-pages-sans-session"
tags: [front, invitation, auth, erreurs, pistes]
---

## Objectif utilisateur

L’invité dont le code est juste mais l’invitation refusée apprend pourquoi, et quoi faire, au lieu de redemander un code pour rien.

## Contexte

Réf : **P329.06** du fichier de pistes. Quatre 409 distincts devenaient « Cette invitation ne peut plus être acceptée », et un 403 parlait d’un « compte connecté » à qui ne l’est pas. La voie du mot de passe, sur la même page, affichait déjà la phrase de l’API.

## Décision du porteur (déléguée)

> à la vérification du code, un 409 affiche la phrase de l'API, comme la voie du mot de passe ; `invitation.already_member` offre en plus le lien « Me connecter » déjà rendu au 401 ; un 403 `invitation.email_mismatch` ou `invitation.phone_mismatch` dit, sur cette voie sans session, « Le compte de ce numéro n'est pas celui que cette invitation attend. Utilisez un autre numéro. » ; la page d'un compte connecté garde sa phrase ; le 401 et le 410 ne changent pas ; aucun refus de l'API ne change ; tests : chaque 409 rendu avec sa phrase par les deux voies, « Me connecter » pour `already_member` seul, 403 sans session sans « compte connecté » ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

Aucun changement d’API. Lus sur `POST /api/public/invitations/{token}/verify` : 409 `invitation.already_member`, `invitation.service_provider_profile_exists`, `invitation.profile_unavailable`, `invitation.tenant_already_linked` ; 403 `invitation.email_mismatch`, `invitation.phone_mismatch`.

## Contraintes strictes (métier)

- Le 401 et le 410 ne changent pas.
- La page d’un compte connecté garde sa phrase.
- Aucune règle d’acceptation ne change.

## Delta à produire

- [x] À la vérification du code : la phrase de l’API sur un 409, « Me connecter » pour un membre, une phrase propre au 403 sans session.
- [x] Texte `fr` et `en`, texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — Chaque 409 affiche sa phrase, par le code comme par le mot de passe.
- [x] AC2 — « Me connecter » n’est offert, parmi les 409, que pour `already_member`.
- [x] AC3 — Un 403 sans session ne parle pas de « compte connecté ».

## Hors périmètre

- Ne plus offrir « Continuer avec mon numéro » après un refus définitif.

## Notes d'implémentation

- Le test joue la vraie server action de la voie du mot de passe : la parité des deux voies est éprouvée, pas supposée.
- Ablations : « Me connecter » offert sur tout 409 → 1 rouge ; la phrase fixe remise sur les 409 → 4 rouges.
