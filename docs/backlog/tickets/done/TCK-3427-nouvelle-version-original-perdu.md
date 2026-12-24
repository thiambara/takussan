---
id: TCK-3427
title: "Un document dont le fichier d'origine est perdu reçoit une nouvelle version"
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
    - "docs/features.md#110-documents--contrats"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-289--lire-un-fichier-absent-ou-illisible-sur-le-disque-des-médias"
tags: [documents, versions, medias, back, pistes]
---

## Objectif utilisateur

Qui dépose une nouvelle version d'un document dont le fichier est perdu répare le document, au lieu de recevoir une erreur.

## Contexte

Réf : **P289.04** du fichier de pistes. Au premier remplacement, l'original est copié en version 1 (TCK-2898) ; perdu, la copie levait et l'envoi rendait 500.

**Décision du porteur (déléguée)** : « quand le fichier d'origine d'un document n'existe plus sur le disque (`fichierPresent()` faux), l'envoi d'une nouvelle version aboutit : l'absence est rapportée, la version neuve prend le numéro 1 et devient active, et l'entrée `document.version.uploaded` du journal porte une propriété qui dit que l'original n'a pas pu être gardé ; aucune ligne de média n'est effacée, aucun texte neuf à l'écran ; un disque qui ne répond pas fait toujours échouer l'envoi, sans rien écrire ; original présent → rien ne change ; tests : original absent → 201, version neuve servie, absence rapportée et inscrite au journal ; disque injoignable → échec, aucune version ; original présent → il devient la version 1 ; reste : écrire cette exception dans `docs/features.md` (historique des versions, TCK-2898), en session après livraison »

## Contraintes strictes (métier)

- Un disque qui ne répond pas n'est pas un fichier perdu : l'envoi échoue, et rien ne s'écrit (ni version, ni remise à zéro de la vérification).
- Aucune ligne de média n'est effacée.

## Delta à produire

- [x] `DocumentVersionService::uploadVersion()` : l'original absent se saute et se rapporte ; la version neuve prend le numéro 1.
- [x] L'entrée `document.version.uploaded` porte `original_missing: true`, dans ce seul cas.

## Critères d'acceptation

- [x] AC1 — Original absent → 201, version 1 active et servie, une exception rapportée, propriété au journal, ligne de l'original gardée.
- [x] AC2 — Disque injoignable → échec, aucune version, vérification intacte.
- [x] AC3 — Original présent → il devient la version 1, sans propriété au journal.

## Hors périmètre

- L'affichage de cette propriété : aucun texte neuf à l'écran.

## Reste à faire

- écrire cette exception dans `docs/features.md` (historique des versions, TCK-2898), en session après livraison

## Notes d'implémentation

- Le test de la panne garde aussi un disque dont l'écriture marche et dont la présence ne se vérifie pas : sans ce cas, l'écriture en échec masquait l'ablation (panne traitée comme une absence, tout restait vert).
- Ablation : service d'origine → 1 rouge ; panne traitée comme une absence → 1 rouge.
