---
id: TCK-3270
title: "L'archive du coffre se livre sans la pièce dont le fichier manque, et la nomme"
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
    - "docs/features.md#110-documents--contrats"
  models:
    - "docs/models-spec.md#29-bis-documentvaultarchive-"
  adr:
    - "docs/adr/0099-le-coffre-de-documents-la-liste-suit-la-lecture.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-272--ligne-sans-fichier-fichier-perdu--ce-qui-reste-quand-le-disque-des-médias-échoue"
tags: [documents, coffre, medias, back, pistes]
---

## Objectif utilisateur

La personne qui télécharge un dossier de son coffre reçoit toutes les pièces lisibles, et sait lesquelles déposer à nouveau.

## Contexte

Réf : **P272.04** du fichier de pistes. Une seule pièce dont le fichier manquait faisait échouer l'archive entière, sans dire laquelle.

**Décision du porteur** : « l'archive, directe ou préparée, se livre sans la pièce dont le fichier manque, et contient alors un fichier texte qui nomme chaque pièce manquante, dans la langue de la requête ; l'exception est rapportée à l'équipe ; si aucune pièce n'est lisible, refus 422 `document.archive_no_readable_file` ; texte, en `fr` : « Ces pièces n'ont pas pu être jointes. Déposez-les à nouveau : », en `en` : « These documents could not be included. Please upload them again: », et le texte français en `wo` ; tests : une pièce saine et une sans fichier → 200, la saine et la liste ; aucune lisible → 422 ; toutes saines → aucun fichier ajouté ; spec : ADR-0099, amendée par la session »

L'amendement d'ADR-0099 du 2026-12-23 est déjà écrit.

## Contrat de données

- `GET /api/me/document-vault/archive` et l'archive préparée : archive livrée avec « Pièces manquantes.txt », ou 422 `document.archive_no_readable_file`.

## Contraintes strictes (métier)

- Un disque qui ne répond pas n'est pas un fichier manquant : l'archive échoue comme aujourd'hui, et personne n'est invité à redéposer une pièce qui existe.
- Une pièce manquante n'est pas comptée ni journalisée comme lue.

## Delta à produire

- [x] `ArchiveDuCoffre::construire()` : la pièce absente se saute, se rapporte et se nomme.
- [x] `PrivateMediaAccess::fichierPresent()`.
- [x] `lang/*/documents.php` et `errors.document.archive_no_readable_file`, texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — Une pièce saine et une sans fichier → 200, la saine et la liste, dans la langue de la requête ; une exception rapportée.
- [x] AC2 — Aucune pièce lisible → 422 `document.archive_no_readable_file`.
- [x] AC3 — Toutes saines → aucun fichier ajouté.
- [x] AC4 — L'archive préparée est prête, avec la même liste.
- [x] AC5 — Disque injoignable → 500, comme avant.

## Hors périmètre

- Un document sans aucune ligne de média : il reste sauté sans être nommé, sa fiche le dit déjà (TCK-2770).
- Le front : un 422 du coffre y a déjà son texte général.

## Notes d'implémentation

- Hypothèse : la décision ne donne ni le nom du fichier texte (« Pièces manquantes.txt », « Missing documents.txt ») ni le message du 422 ; les deux sont tirés du texte validé.
- Ablation : sans le correctif, 3 rouges ; sans la distinction panne / absence, 1 rouge (422 au lieu de 500).
