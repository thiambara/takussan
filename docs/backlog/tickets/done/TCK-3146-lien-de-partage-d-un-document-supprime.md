---
id: TCK-3146
title: "Le lien de partage d'un document supprimé rend 410, plus une erreur 500"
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
    - "docs/features.md#110-documents--contrats"
  models:
    - "docs/models-spec.md#29-documentsharelink-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-260--coffre-de-documents"
tags: [back, documents, partage, pistes]
---

## Objectif utilisateur

Le destinataire d'un lien dont le document a été supprimé lit que le lien n'est plus valide, au lieu d'une erreur qui
lui propose de réessayer.

## Contexte

Réf : **P260.02** du fichier de pistes.

`Document` se supprime en douceur : ses liens restent en base, et la lecture publique appelait une méthode sur un
document nul. La page de réception sait déjà dire un 410.

## Contraintes strictes (métier)

- Même réponse qu'un lien révoqué : statut 410, code `share_link.revoked`, aucun texte neuf.
- Le refus passe avant la demande de mot de passe.

## Delta à produire

- [x] `DocumentShareLinkService::validate` : 410 quand le document n'existe plus.
- [x] Test : `DocumentShareLinkTest`, lien libre et lien protégé, lecture et téléchargement.

## Critères d'acceptation

- [x] AC1 — Document supprimé : `GET /api/share/{token}` et `…/download` rendent 410 `share_link.revoked`.
- [x] AC2 — Un lien protégé rend le même 410, sans demander son mot de passe.

## Hors périmètre

- Écrire `revoked_at` à la suppression du document : la lecture suffit, et la ligne garde sa trace.
- Un porteur supprimé (P260.04, à valider).

## Notes d'implémentation

- Ablations : contrôle retiré, 500 ; contrôle placé après le mot de passe, 401 pour le lien protégé.
- La page de réception n'a pas changé : `ShareReception.test.tsx` garde déjà son état « lien plus valide » sur un 410.
