---
id: TCK-3822
title: "Une photo se déplace par un geste, et la collecte n'envoie que ce qui change"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
    - "docs/features.md#212-radar--acquisition-dannonces"
  models:
    - "docs/models-spec.md#3-property"
  adr:
    - "docs/adr/0153-une-ecriture-sur-une-lecture-perimee.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-330--écritures-dapi-qui-remplacent-une-liste-entière-sans-juger-la-version-lue"
tags: [back, front, photos, radar, concurrence, pistes]
---

## Objectif utilisateur

La couverture qu'un collègue vient de choisir reste quand on déplace une autre photo, et changer la fréquence d'un site collecté ne remet pas ses anciennes adresses.

## Contexte

Réf : **P330.09** du fichier de pistes. L'écran renvoyait toute la grille telle qu'il l'avait lue : deux photos prenaient le même rang. Les réglages d'un site collecté repartaient tous, et une relecture effaçait la saisie.

## Décision du porteur (déléguée)

> photos : l'écran envoie le geste, la photo déplacée et sa nouvelle place, « Couverture » valant la première ; l'API l'applique sous verrou, refait les rangs de 1 à n, et la grille est relue ; la forme `order` reste admise, les photos qu'elle ne nomme pas rangées à la suite ; une couverture ne change que si quelqu'un met une photo en tête, et entre deux choix le dernier l'emporte ; collecte : n'envoyer que les champs changés, et garder la saisie quand la liste est relue ; chaîne IA et portée d'une fonction : rien de plus que l'avertissement de P303.10 (ADR-0153 § 4) ; brouillon d'assistant : inchangé, une seule personne est en cause ; tests : photo ajoutée et mise en couverture par l'un, troisième photo déplacée par l'autre → la couverture reste, aucun rang en double ; fréquence seule changée → adresses et pages réglées entre-temps gardées

## Contrat de données

- `PUT /api/properties/{property}/media/reorder` : `{ media_id, position }` (`position` à partir de 1 ; au-delà de la fin, la fin).
- La forme `{ order: [...] }` reste admise ; les photos qu'elle ne nomme pas passent à la suite.
- Les deux formes ensemble, ou un geste incomplet : 422.

## Contraintes strictes (métier)

- Les rangs sont refaits de 1 à n, sous le verrou du bien.
- Déplacer une photo ne change pas son URL (TCK-892).

## Delta à produire

- [x] `ReorderPropertyMediaRequest` : les deux formes ; `PropertyMediaController::reorder()` : ordre enregistré relu sous verrou.
- [x] `MediaManager` : `onReorder({ mediaId, position })`, puis la grille relue.
- [x] `ReglagesDuSite` : `useSaisieRelue`, champs changés seuls, valeur changée ailleurs dite sous le champ.

## Critères d'acceptation

- [x] AC1 — Photo ajoutée et mise en couverture par l'un, troisième photo déplacée par l'autre : la couverture reste, aucun rang en double.
- [x] AC2 — Entre deux choix de couverture, le dernier l'emporte.
- [x] AC3 — Fréquence seule changée : ni les pages ni les adresses ne partent.
- [x] AC4 — Une relecture de la liste garde la saisie des réglages du site.

## Hors périmètre

- Chaîne de modèles IA, portée d'une fonction, brouillon d'assistant : inchangés, par décision.

## Notes d'implémentation

- Une photo inconnue du bien (déjà supprimée, ou d'un autre bien) ne déplace rien et rend 200, comme le faisait `order` ; la grille relue le montre.
- La relecture qui suit un déplacement est ignorée si un autre geste ou un envoi a eu lieu entre-temps : elle est plus vieille que la grille.
- « Enregistrer » sans rien avoir changé n'envoie plus rien ; l'écran affiche déjà « Aucune modification ».
- `RadarCollecte.tck-2438` attendait les trois champs à chaque envoi : adapté.
- Ablations : anciens réglages envoyés en bloc, 3 rouges ; grille non relue, 3 rouges ; relecture périmée appliquée, 1 rouge.
