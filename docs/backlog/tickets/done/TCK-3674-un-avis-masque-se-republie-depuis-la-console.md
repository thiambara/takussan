---
id: TCK-3674
title: "Un avis masqué par erreur se republie depuis la console"
status: done
phase: P2
family: applicatif
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#111-avis--réputation"
  models: []
  adr:
    - "docs/adr/0043-avis-cible-eligibilite-moderation-et-verrou-plateforme.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-314--décisions-du-personnel-que-rien-ne-permet-de-reprendre"
tags: [back, front, avis, moderation, console, pistes]
---

## Objectif utilisateur

Le super-admin répare un masquage injuste : l'avis revient sur la fiche publique et compte de nouveau dans la note.

## Contexte

Réf : **P314.05** du fichier de pistes. Un avis masqué par l'agence ne pouvait être republié par personne : 403 à l'agence, 409 `moderation.already_decided` à la console, et son auteur ne peut pas en déposer un second.

**Décision du porteur (déléguée)** : validé — un avis masqué se republie depuis la console : transition `rejected` → `approved` ouverte au seul `super_admin`, avec motif obligatoire et ligne de journal ; la console donne à voir les avis masqués par un filtre de la file existante, sans autre changement de cet écran ; l'agence garde ses gestes actuels, et l'auteur un seul avis par bien ; le masquage par l'agence écrit aussi sa ligne de journal ; ni avis ni notification neufs ; ADR-0043 amendé le 2026-12-25 ; tests : masqué par l'agence puis republié → la note du bien le compte de nouveau, republication par l'agence → 403, seconde republication → 409

## Contrat de données

- `GET /api/admin/moderation/dossiers?filter[type]=review&filter[status]=hidden` : les avis masqués, dont la source porte `reason_code: hidden` et la seule décision `republish`.
- `POST /api/admin/moderation/review:{id}/decide` avec `{decision: republish, reason}`.

## Contraintes strictes (métier)

- La republication n'existe que sous `/api/admin/*`, au `super_admin`. L'agence reçoit 403, y compris dans une course entre deux modérateurs.
- Les avis masqués n'entrent ni dans la file par défaut, ni dans le compte de l'accueil, ni dans le retard de plus de 7 jours.

## Delta à produire

- [x] `ReviewStatus` : `rejected` → `approved`, réservé à `ReviewModerationService::republish()`.
- [x] Décision `republish` de `UnifiedModerationService`, motif en toutes lettres exigé (422 sinon).
- [x] Journal : `review.hidden` au masquage (agence et plateforme), `review.republished` à la republication.
- [x] Filtre « Masqué » de l'onglet Avis, et « Republier l'avis » dans le dossier.

## Critères d'acceptation

- [x] AC1 — Masqué par l'agence puis republié : la note et le nombre d'avis du bien le comptent de nouveau.
- [x] AC2 — Republication demandée par l'agence → 403 ; seconde republication → 409 ; sans motif → 422.
- [x] AC3 — Le masquage par l'agence et la republication laissent chacun une ligne de journal.
- [x] AC4 — Le filtre « Masqué » rend les seuls avis masqués ; sans lui, la file et ses comptes ne changent pas.
- [x] AC5 — À l'écran, « Republier l'avis » reste inactif sans motif, puis part avec lui.

## Hors périmètre

- Le motif du masquage dans le dossier de la console (l'écran ne change pas au-delà du filtre et du geste).
- La republication en lot.

## Notes d'implémentation

- La transition s'ouvre dans l'enum, mais `approve()` refuse toujours un avis masqué : la policy se juge avant le verrou, et une approbation autorisée sur un avis en attente, jouée après un masquage, l'aurait republié au nom de l'agence.
- Le motif est un texte, pas un code : les codes existants nomment des fautes (fraude, spam…).
- « Nouvel avis » part à l'agence si l'avis n'avait jamais été publié : c'est la règle existante de la première publication, et rien n'est ajouté.
- Ablations : la garde d'`approve()` retirée → `the agency never republishes` rouge ; le journal du masquage retiré → le test de bout en bout rouge ; le retard compté sur les avis masqués → le test du filtre rouge ; à l'écran, le motif rendu facultatif → le test du dossier rouge.
