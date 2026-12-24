---
id: TCK-3429
title: "Une version dont le fichier est perdu ne se restaure pas"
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

Restaurer une ancienne version ne rend jamais illisible un document qui se lisait.

## Contexte

Réf : **P289.05** du fichier de pistes. La restauration ne regardait pas le disque : une version au fichier perdu devenait le fichier servi, en 200.

**Décision du porteur (déléguée)** : « restaurer une version dont le fichier n'existe plus sur le disque (`fichierPresent()` faux) est refusé en 422 `document.version_file_missing`, et la version active, la vérification et l'échéance du document ne changent pas ; un disque qui ne répond pas fait échouer la restauration, sans rien écrire ; message, en `fr` : « Le fichier de cette version est introuvable : elle ne peut pas être restaurée. », en `en` : « This version's file cannot be found: it cannot be restored. », et le texte français en `wo`, affiché dans le dialogue de restauration, qui montre déjà l'erreur ; tests : version sans fichier → 422 codé, version active inchangée ; panne → échec, rien d'écrit ; version saine → restaurée comme aujourd'hui ; reste : à l'ouverture d'un document, vérifier la présence du seul original, jamais des vignettes, et rendre 404 `document.file_missing`, que le coffre lira avant d'ouvrir l'onglet »

## Contrat de données

- `POST /api/documents/{id}/versions/{version}/restore` : 422 `document.version_file_missing` quand le fichier de la version n'est plus sur le disque.

## Contraintes strictes (métier)

- Le refus précède toute écriture : version active, vérification et échéance inchangées.
- Un disque qui ne répond pas fait échouer la restauration, sans dire que le fichier est perdu.

## Delta à produire

- [x] `DocumentVersionService::restoreVersion()` vérifie la présence du fichier, sous le verrou déjà pris.
- [x] `errors.document.version_file_missing` en `fr`, `en`, et le texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — Version sans fichier → 422 codé, dans la langue de la requête ; version active, vérification et échéance inchangées.
- [x] AC2 — Panne du disque → 500, rien d'écrit.
- [x] AC3 — Version saine → restaurée comme avant.

## Hors périmètre

- Le dialogue de restauration : il affiche déjà le message de l'API (`VersionsDuDocument.tsx`).

## Reste à faire

- à l'ouverture d'un document, vérifier la présence du seul original, jamais des vignettes, et rendre 404 `document.file_missing`, que le coffre lira avant d'ouvrir l'onglet

## Notes d'implémentation

- Une version déjà active rend toujours 200 sans vérification : le geste n'y change rien.
- Ablation : garde retirée → rouge (200 au lieu de 422) ; panne traitée comme une absence → rouge (422 au lieu de 500).
