---
id: TCK-3423
title: "Le PDF d'un état des lieux reprend l'original d'une vignette perdue, et dit combien de photos manquent"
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
    - "docs/features.md#19-état-des-lieux--inventaires"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-289--lire-un-fichier-absent-ou-illisible-sur-le-disque-des-médias"
tags: [inventory, pdf, medias, back, pistes]
---

## Objectif utilisateur

Qui télécharge un état des lieux y trouve toutes les photos qui se lisent encore, et sait quand il en manque une.

## Contexte

Réf : **P289.01** du fichier de pistes. Sur un disque qui lève à la lecture d'un objet absent (R2), une vignette perdue sortait la photo du PDF sans essayer l'original, et rien ne le disait.

**Décision du porteur (déléguée)** : « dans le PDF d'un état des lieux, une vignette qui ne se lit pas (absente ou en erreur) laisse place à l'original réduit ; une photo dont l'original ne se lit pas non plus reste omise, le PDF rend toujours 200, et la pièce concernée porte sous ses photos une ligne qui en dit le nombre : « Une photo de cette pièce n'a pas pu être jointe à ce document. », au pluriel « N photos de cette pièce n'ont pas pu être jointes à ce document. », par une clé de `lang/*/inventories.php` (en `en` : « One photo of this room could not be included in this document. », « N photos of this room could not be included in this document. » ; texte français en `wo`) ; l'empreinte ne change pas ; tests, sur un disque qui lève : vignette absente → la photo est dans le PDF et aucune ligne ; original absent aussi → la ligne ; toutes saines → aucune ligne »

## Contraintes strictes (métier)

- Le PDF rend toujours 200 : une photo illisible est omise, jamais bloquante.
- L'empreinte imprimée ne change pas.

## Delta à produire

- [x] `PdfImageEmbedder` : une vignette dont la lecture lève laisse place à l'original réduit.
- [x] `InventoryController::groupRoomPhotos()` compte les photos omises par pièce ; le gabarit l'écrit sous les photos de la pièce.
- [x] `inventories.pdf.photos_missing` en `fr`, `en`, et le texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — Vignette absente, original présent → la photo est dans le PDF, aucune ligne.
- [x] AC2 — Original absent aussi → photo omise, 200, et la ligne dans la pièce concernée, au singulier comme au pluriel, dans la langue de la requête.
- [x] AC3 — Toutes saines → aucune ligne.
- [x] AC4 — L'empreinte est la même dans les trois cas.

## Hors périmètre

- La signature d'un état des lieux dont une photo est perdue (P289.02), à valider par le porteur.
- Le texte « Aucune photo » du rapport d'intervention (P289.08). Son PDF passe par le même lecteur : il profite du repli sur l'original, pas de la ligne.

## Notes d'implémentation

- Pluriel écrit par intervalles (`{1}`, `[2,*]`) : Laravel n'a pas de règle de pluriel pour `wo` et rendrait toujours le singulier.
- Une vignette en échec laisse une trace `pdf.image_conversion_failed` au journal, distincte de `pdf.image_embed_failed` (photo omise).
- Ablation : `PdfImageEmbedder` d'origine → 1 rouge (vignette perdue) ; ligne retirée du gabarit → 2 rouges.
