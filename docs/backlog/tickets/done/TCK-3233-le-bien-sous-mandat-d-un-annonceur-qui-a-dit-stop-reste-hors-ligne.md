---
id: TCK-3233
title: "Le bien sous mandat d'un annonceur qui a dit STOP ne se remet pas en ligne"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#3-property"
  adr:
    - "docs/adr/0079-la-publication-sous-mandat-takussan.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-265--publication-pour-lannonceur-et-mandat-du-radar"
tags: [radar, mandat, donnees-personnelles, back, pistes]
---

## Objectif utilisateur

L'annonceur qui a dit STOP ne voit plus jamais son logement ni son numéro remis en ligne par l'espace des mandats.

## Contexte

Réf : **P265.02** du fichier de pistes. Règle : ADR-0079, amendement du 2026-12-23, § 1.

**Décision du porteur** : « un bien sous mandat dont l'annonceur a dit STOP (`do_not_contact`) ne redevient jamais public, par aucune voie (`publish`, `PUT …/status`, `PUT …/visibility`, `PATCH`) : refus 422 `property.advertiser_opted_out`, jugé au point commun des sauvegardes ; message, en `fr` : « Cet annonceur a demandé le retrait de ses annonces. », en `en` : « This advertiser asked for their listings to be taken down. », et le texte français en `wo` ; un bien que l'annonceur tient dans son propre compte n'est pas touché ; tests : révocation puis chaque voie → refus et bien hors ligne ; spec : ADR-0079, amendée par la session »

## Contrat de données

- Refus 422 `property.advertiser_opted_out` sur les quatre voies ; `abilities.publish` et `abilities.make_available` à faux.

## Contraintes strictes (métier)

- Le refus couvre toute sauvegarde qui rapproche le bien de l'affichage, comme le verrou plateforme (ADR-0043).
- Un bien repris, ou publié dans le compte de l'annonceur, garde ses gestes.

## Delta à produire

- [x] Garde dans `PropertyObserver::updating()`, exemption de modération comprise.
- [x] Aptitudes du bien, fiche et liste.
- [x] Message dans les trois langues.

## Critères d'acceptation

- [x] AC1 — Après la révocation, `publish`, `PUT …/status`, `PUT …/visibility` et `PATCH` → 422, et le bien reste hors ligne.
- [x] AC2 — Les aptitudes disent la même chose que les routes, sur la fiche et dans la liste.
- [x] AC3 — Un bien repris avant le STOP se republie par son titulaire.
- [x] AC4 — Sans STOP, un bien sous mandat se dépublie et se republie.

## Hors périmètre

- Une remise en ligne en cours à l'instant même du STOP (deux transactions croisées).

## Notes d'implémentation

- Le refus reprend la forme du verrou plateforme (`movesTowardPublic`), plus large que « en ligne » : `PUT …/status` sur un
  bien archivé et privé ne l'affiche pas à lui seul, mais la décision ferme chaque voie.
- Ablation : la garde de l'observateur retirée, `PUT …/status` et l'approbation sous exemption rougissent. Les autres voies
  restent refusées par `GestesDuBien::refusDeLaPublication()`, que `publish` lit avant d'écrire.
- La marque `metadata.radar_mandate` fait foi : aucune requête de l'API n'écrit `metadata` d'un bien.
