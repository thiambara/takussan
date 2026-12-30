---
id: TCK-3816
title: "L'édition d'un bien envoie les équipements ajoutés et retirés, et non la liste finale"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#3-property"
  adr:
    - "docs/adr/0153-une-ecriture-sur-une-lecture-perimee.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-330--écritures-dapi-qui-remplacent-une-liste-entière-sans-juger-la-version-lue"
tags: [back, front, biens, equipements, pistes]
---

## Objectif utilisateur

Deux personnes complètent les équipements du même bien sans que la seconde efface l'ajout de la première.

## Contexte

Réf : **P330.05** du fichier de pistes. L'écran envoyait la liste finale dès qu'un équipement était touché, et l'API détachait tout ce qui n'y était pas.

## Décision du porteur (déléguée)

> l'édition d'un bien envoie les équipements ajoutés et ceux retirés, et non plus la liste finale ; `POST properties/{property}/tags` admet pour cela deux listes facultatives, `add_tag_ids` et `remove_tag_ids`, à la place de `tag_ids`, qui garde son sens actuel (remplacer la liste) pour les autres appelants, assistant de création compris ; les deux formes ensemble, ou le même équipement dans les deux listes : 422 ; `tag_names` ne fait qu'ajouter avec la forme neuve ; seuls des équipements se retirent, et retirer un équipement déjà absent ou ajouter un équipement déjà présent ne change rien et ne rend pas d'erreur ; l'écriture se fait dans une transaction, et réindexation, passage en modération et auteur du rattachement restent ceux d'aujourd'hui ; à l'écran, ajouts et retraits se comptent depuis la liste d'où la personne est partie, même si la page a été relue depuis ; aucun texte neuf ; tests : deux ajouts partis de la même lecture → les deux restent ; un retrait ne touche pas l'ajout d'un collègue ; un tag d'un autre type survit ; les tests de la forme actuelle restent verts

## Contrat de données

- `POST /api/properties/{property}/tags`, au choix :
  - `tag_ids` : remplace les équipements, sens inchangé ;
  - `add_tag_ids` et/ou `remove_tag_ids` : le geste. `tag_names` s'ajoute dans les deux formes.
- 422 : `tag_ids` avec l'une des deux autres clés ; aucune des trois ; un même identifiant à ajouter et à retirer.
- Réponse inchangée.

## Contraintes strictes (métier)

- Seuls des équipements se retirent : un tag d'un autre type nommé dans `remove_tag_ids` reste, sans erreur.
- Un ajout déjà fait ou un retrait déjà fait ne change rien et ne rend pas d'erreur.
- Réindexation, passage en modération et auteur du rattachement inchangés.

## Delta à produire

- [x] `SyncPropertyTagRequest` : les deux formes ; `PropertyTagController::sync()` : une transaction, bien verrouillé.
- [x] `changePropertyTagsAction` et `changePropertyTags` ; `PropertyForm` compte les gestes depuis la liste de départ.
- [x] `useFormulaireRelu().departDe()` : la valeur d'avant la première relecture.

## Critères d'acceptation

- [x] AC1 — Deux ajouts partis de la même lecture restent tous les deux.
- [x] AC2 — Un retrait ne touche ni l'ajout d'un collègue, ni un tag d'un autre type.
- [x] AC3 — Le bien relu pendant la saisie : seuls les gestes de la personne partent.
- [x] AC4 — Les tests de la forme actuelle restent verts, sans retouche.

## Hors périmètre

- L'assistant de création garde `tag_ids` (décision).
- Journaliser les équipements d'un bien.

## Notes d'implémentation

- `remove_tag_ids` n'a pas de règle d'existence : l'équipement a pu être fusionné ou retiré du référentiel depuis la lecture.
- La transaction et le verrou du bien couvrent aussi la forme `tag_ids`. Réindexation et modération restent après la transaction, comme avant.
- La forme se choisit par la présence d'une clé, même vide : `add_tag_ids: []` est un geste nul, pas un remplacement par rien.
- Ablations : le geste traité comme un remplacement, 3 rouges ; les gestes comptés depuis le bien relu, 1 rouge à l'écran.
- Fusion avec TCK-3801 (« Enregistrer et publier » reste sur la page) : la liste de départ suit aussitôt l'enregistrement sur place. Sans cela,
  retirer l'équipement tout juste ajouté, avant que le bien soit relu, n'envoyait rien. Test écrit d'abord, rouge sans le correctif.
