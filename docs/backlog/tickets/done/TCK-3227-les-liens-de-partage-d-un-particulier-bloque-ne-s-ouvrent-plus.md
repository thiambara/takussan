---
id: TCK-3227
title: "Les liens de partage créés par un particulier bloqué rendent 410 jusqu'à son rétablissement"
status: done
phase: P2
family: bug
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
    - "docs/models-spec.md#1-user"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-263--compte-bloqué-ou-supprimé-hors-session"
tags: [api, documents, comptes, securite, pistes]
---

## Contexte

Réf : **P263.05** du fichier de pistes, `validé` par le porteur le 2026-12-23. Critère accordé : V2.

`DocumentShareLinkService::validate` ne lisait jamais le créateur du lien : un compte bloqué gardait ses pièces ouvertes
au public.

## Décision du porteur

tant que son créateur est bloqué, un lien de partage rend 410 s'il a été créé par un particulier ; un lien créé par un membre du personnel de l'agence du document reste ouvert, et l'agence peut le révoquer ; test : compte bloqué, rétabli, lien d'un collègue inchangé

## Delta à produire

- [x] `validate` rend 410 `share_link.revoked` quand le créateur est `blocked` et n'est pas du personnel de l'agence du
  document. Aperçu et téléchargement passent tous deux par là.
- [x] `AuteurDuDocument::estDuPersonnel()` : la règle existe déjà pour nommer les auteurs, elle devient lisible ailleurs.

## Critères d'acceptation

- [x] AC1 — Propriétaire bloqué → 410 à la lecture et au téléchargement, avant de demander un mot de passe ; `revoked_at`
  reste nul ; rétabli → 200.
- [x] AC2 — Le lien d'un collègue sur le même document ne bouge pas.
- [x] AC3 — Agent de l'agence bloqué → son lien reste ouvert, et un administrateur de l'agence le révoque.
- [x] AC4 — Document sans agence, ou créateur du personnel d'une autre agence → un particulier : 410.

## Hors périmètre

- Le compte effacé (P260.03) et le porteur supprimé (P260.04).
- Le bailleur bloqué dans une agence (profil, non compte) : TCK-2729 le règle déjà.
- Les liens créés avec un jeton volé, qui survivent au changement de mot de passe : constaté par la piste, non tranché.
- La liste des liens d'un document montre encore le lien suspendu : l'agence peut ainsi le révoquer.

## Notes d'implémentation

- Le code est celui d'un lien révoqué : la page de réception sait le dire, et le visiteur n'apprend pas le blocage.
- « Du personnel » compte un profil de tout statut, supprimé compris : le lien a été créé au nom de l'agence.
- Le lien d'un opérateur de la plateforme bloqué est traité comme celui d'un particulier : la décision n'excepte que le
  personnel de l'agence.
- Rouge avant correctif : 3 cas (200 au lieu de 410). Ablations : la garde retirée → 3 rouges ; l'exception du personnel
  retirée → 1 rouge ; l'agence du profil non lue → 1 rouge.
