---
id: TCK-3435
title: "Une photo illisible se dit dans le rapport d'intervention, se remplace dans les vignettes et n'arrête plus la duplication"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3423]
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
    - "docs/features.md#19-état-des-lieux--inventaires"
    - "docs/features.md#11-gestion-des-biens"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-289--lire-un-fichier-absent-ou-illisible-sur-le-disque-des-médias"
tags: [maintenance, etat-des-lieux, biens, medias, back, front, pistes]
---

## Objectif utilisateur

Le lecteur d'un rapport d'intervention sait qu'une photo manque, les vignettes montrent la photo tant que l'original existe, et la copie d'un bien aboutit avec les photos qui restent.

## Contexte

Réf : **P289.08** du fichier de pistes. Le rapport écrivait « Aucune photo. » quand aucune photo ne se lisait ; une vignette perdue restait une image cassée ; une photo absente faisait échouer la duplication alors que la copie existait déjà.

**Décision du porteur (déléguée)** : « rapport d'intervention : une vignette qui ne se lit pas laisse place à l'original réduit, par le repli de P289.01 ; « Aucune photo. » ne s'écrit que si la demande n'a aucune photo dans ce groupe ; quand des photos n'ont pas pu être lues, le groupe garde les autres et porte une ligne qui en dit le nombre : « Une photo n'a pas pu être jointe à ce document. », au pluriel « N photos n'ont pas pu être jointes à ce document. », par une clé de `lang/*/maintenance.php` (en `en` : « One photo could not be included in this document. », « N photos could not be included in this document. » ; texte français en `wo`), et le PDF rend toujours 200 ; vignettes d'état des lieux et d'intervention : une vignette qui ne se charge pas essaie une seule fois l'original, par un repli commun, sans texte neuf ; duplication avec `copy_media=true` : une photo dont le fichier n'existe plus (`fichierPresent()` faux) est sautée et rapportée, les autres sont copiées et la réponse est 201 ; tests : groupe vide → « Aucune photo. », vignette absente → la photo, original absent aussi → la ligne et non « Aucune photo. », vignette en échec → l'original puis plus d'essai, une photo sur trois absente → 201, une seule copie avec deux photos ; reste : une panne du disque pendant la duplication rend toujours une erreur alors que la copie existe déjà »

## Contrat de données

- `GET /api/maintenance-requests/{id}/completion-report/pdf` : 200 dans tous les cas, comme avant.
- `POST /api/properties/{property}/duplicate` avec `copy_media=true` : 201 quand une photo de la source n'est plus sur le disque.

## Direction UX / Artistique

Aucun texte neuf dans les vignettes : la photo d'origine prend la place de la vignette en échec.

## Contraintes strictes (métier)

- « Aucune photo. » n'est vrai que si la demande n'a aucune photo dans le groupe.
- Une panne du disque n'est pas une absence : la duplication ne saute que les fichiers absents.

## Delta à produire

- [x] `MaintenanceCompletionReportController` compte les photos illisibles ; le gabarit les dit.
- [x] `maintenance.completion_report_pdf.photos_missing` en `fr`, `en`, et le texte français en `wo`.
- [x] Un repli commun des vignettes privées vers l'original : état des lieux et intervention.
- [x] `PropertyDuplicationService` saute et rapporte une photo au fichier absent.

## Critères d'acceptation

- [x] AC1 — Groupe vide → « Aucune photo. » ; vignette absente → la photo ; original absent aussi → la ligne, au singulier et au pluriel, sans « Aucune photo. » ; 200 à chaque fois.
- [x] AC2 — Vignette en échec → l'original, puis plus d'essai.
- [x] AC3 — Une photo sur trois absente → 201, une seule copie, deux photos, une exception rapportée.

## Reste à faire

- Une panne du disque pendant la duplication rend toujours une erreur alors que la copie existe déjà.

## Hors périmètre

- La photo d'entrée rappelée à côté d'un élément de sortie (`entry_thumbnail_url`) : l'API n'en émet pas l'original.

## Notes d'implémentation

- Le repli du rapport vers l'original venait déjà de TCK-3423, dans l'embarqueur commun ; un test le garde ici aussi.
- L'original des photos d'un bien est sur le disque PRIVÉ, seules ses conversions sont publiques : un test de duplication qui retire le fichier du disque public reste vert sans rien prouver.
- La duplication vérifie la présence AVANT de copier (un appel au stockage par photo) : la copie existe déjà, et une présence illisible lève, donc une panne ne passe pas pour une perte.
- `VignettePrivee` retient l'échec par URL signée : renouvelée, la vignette est réessayée. Il sert aussi les écrans d'intervention que la piste ne citait pas (décision du devis, demande envoyée, invitation du prestataire), qui avaient la même vignette sans repli.
- Ablation : photo absente non sautée → 1 rouge ; panne prise pour une absence → 1 rouge ; compte des photos manquantes retiré → 2 rouges ; « Aucune photo. » écrit malgré un manque → 1 rouge ; repli de l'embarqueur retiré → 1 rouge ; échec non rattaché à l'URL → 1 rouge ; repli des vignettes retiré → 1 rouge.
