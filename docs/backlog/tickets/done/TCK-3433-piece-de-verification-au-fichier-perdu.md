---
id: TCK-3433
title: "Une pièce de vérification au fichier perdu se dit, au lieu d'une erreur et d'une image cassée"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-289--lire-un-fichier-absent-ou-illisible-sur-le-disque-des-médias"
tags: [kyc, medias, console, back, front, pistes]
---

## Objectif utilisateur

L'examinateur d'un dossier de vérification sait qu'une pièce ne s'affiche pas, au lieu de regarder une image cassée.

## Contexte

Réf : **P289.07** du fichier de pistes. Une pièce dont le fichier n'est plus sur le disque rendait 500 sans code, et la console laissait une image cassée.

**Décision du porteur (déléguée)** : « une pièce du dossier de vérification dont le fichier n'existe plus sur le disque (`fichierPresent()` faux) rend 404 `kyc.document_file_missing`, rapporté, par la route de l'agence comme par celle de la console ; la présence se vérifie après les gardes et après l'inscription au journal des consultations, qui ne change pas ; un disque qui ne répond pas rend l'erreur d'aujourd'hui ; message, en `fr` : « Le fichier de cette pièce est introuvable. », en `en` : « This document's file cannot be found. », et le texte français en `wo` ; dans la console, une image de pièce qui ne se charge pas (vignette, côte à côte, visionneuse) laisse place à l'icône de fichier et au texte « Cette pièce ne s'affiche pas. » (en `en` : « This document cannot be displayed. », texte français en `wo`), la vignette reste cliquable, et un lien renouvelé fait réessayer l'image ; tests : fichier absent → 404 codé sur les deux routes, consultation inscrite comme aujourd'hui, panne → erreur inchangée, pièce saine → 200, image en échec → le texte et non l'image cassée, lien neuf → nouvel essai ; reste : côté agence, dire qu'une pièce est perdue avant d'ouvrir l'onglet et inviter à la redéposer quand le dossier le permet, et le même état pour une pièce PDF dans la console »

## Contrat de données

- `GET /api/kyc/documents/{media}` et `GET /api/admin/kyc/documents/{media}` : 404 `kyc.document_file_missing` quand le fichier n'est plus sur le disque.

## Direction UX / Artistique

L'icône de fichier et la phrase prennent la place de l'image, dans le cadre qui existe déjà.

## Contraintes strictes (métier)

- Les gardes et l'inscription au journal des consultations précèdent la vérification du fichier, et ne changent pas.
- Un disque qui ne répond pas n'est pas un fichier absent : il rend l'erreur d'avant.

## Delta à produire

- [x] `KycDocumentController` : fichier absent → 404 codé et rapporté.
- [x] `errors.kyc.document_file_missing` en `fr`, `en`, et le texte français en `wo`.
- [x] Console : le repli d'une image de pièce en échec (vignette, côte à côte, visionneuse).
- [x] Texte `superAdmin.pages.kyc.pieceIllisible` en `fr`, `en`, et le texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — Fichier absent → 404 `kyc.document_file_missing`, rapporté, sur les deux routes ; la consultation est inscrite comme avant.
- [x] AC2 — Panne du disque → erreur inchangée ; pièce saine → 200.
- [x] AC3 — Image en échec → l'icône et le texte, aux trois endroits ; la vignette ouvre toujours la visionneuse.
- [x] AC4 — Lien renouvelé → l'image est réessayée.

## Reste à faire

- Côté agence, dire qu'une pièce est perdue avant d'ouvrir l'onglet et inviter à la redéposer quand le dossier le permet, et le même état pour une pièce PDF dans la console.

## Hors périmètre

- Un indicateur de présence du fichier dans la réponse du dossier.

## Notes d'implémentation

- Aucun appel au stockage de plus pour une pièce saine : la présence ne se vérifie qu'après un échec, comme au téléchargement d'un lien de partage (TCK-3425).
- L'échec d'une image est retenu par LIEN, pas par pièce : la file renouvelle le lien avant 15 minutes, et chaque lien neuf redonne sa chance à l'image.
- Une image en échec ne dit pas pourquoi (fichier perdu, lien expiré, panne) : le texte constate, sans affirmer une perte.
- Ablation : distinction absence / panne retirée → 1 rouge ; rapport retiré → 1 rouge ; consultation inscrite seulement si le fichier existe → 1 rouge ; échec retenu par pièce → 1 rouge.
