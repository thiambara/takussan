---
id: TCK-3202
title: "Un lien public se ferme avec le bien, le bail ou la fiche client de son document"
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
tags: [back, documents, autorisation, rgpd, pistes]
---

## Objectif utilisateur

L'agence qui supprime un bien, un bail ou une fiche client n'en laisse aucun document accessible au public.

## Contexte

Réf : **P260.04** du fichier de pistes.

Le lien survivait au porteur, et le porteur supprimé se lisant nul, la branche du personnel de `DocumentPolicy::share`
ne valait plus : personne d'autre que le téléverseur ne pouvait le fermer.

## Décision du porteur

> supprimer un bien, un bail ou une fiche client révoque les liens publics de ses documents, et un lien dont le porteur est déjà supprimé rend 410 ; la restauration ne les rouvre pas ; l'agence lit et révoque les liens d'un document au porteur supprimé ; test : les trois porteurs, un collègue qui liste et révoque, puis la restauration → toujours 410

## Contraintes strictes (métier)

- Aucun lien ne se crée vers un document dont le porteur est supprimé, téléverseur compris.
- Le téléverseur parti de l'agence, jugé sur le porteur corbeille comprise, n'y a plus rien.
- La date d'un lien déjà révoqué ne change pas.

## Delta à produire

- [x] `App\Observers\RevoqueLesLiensDeSesDocuments` sur `Property`, `Lease` et `Customer` (suppression et restauration).
- [x] `DocumentShareLinkService::validate()` : 410 `share_link.revoked` quand le porteur n'existe plus.
- [x] `DocumentPolicy::manageShareLinks()` : lister et révoquer, porteur supprimé compris ; `share()` exige un porteur.
- [x] Tests : `LiensDuPorteurSupprimeTest`.

## Critères d'acceptation

- [x] AC1 — Bien, bail et fiche : suppression → lien révoqué, 410 à la lecture et au téléchargement, 410 après
  restauration.
- [x] AC2 — Porteur supprimé avant cette règle : 410 tout de suite, et toujours après restauration.
- [x] AC3 — Un collègue liste et révoque ; créer rend 403, au collègue comme au téléverseur.
- [x] AC4 — Une autre agence et le téléverseur parti : 403 aux deux gestes.

## Hors périmètre

- La lecture d'un document dont le porteur est supprimé (P257.01 et P257.02).
- Le bailleur d'un bien supprimé ne gère pas les liens : la décision nomme l'agence.

## Notes d'implémentation

- La restauration révoque aussi : sans cela, un porteur supprimé avant ce ticket rouvrirait ses liens en revenant.
- Le 410 vaut pour tout porteur absent, pas pour les trois seuls : réservation, profil terminé, compte.
- Six ablations, six rouges : 410 du porteur, date préservée, révocation à la suppression, à la restauration, refus de
  création, porteur lu corbeille comprise.
