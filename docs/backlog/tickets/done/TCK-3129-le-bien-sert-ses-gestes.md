---
id: TCK-3129
title: "Le bien sert ses gestes : menus et sections n'offrent que ce que l'API accorde"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: [TCK-3131]
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#3-property"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
    - "docs/adr/0139-une-fiche-lit-ses-gestes-sur-l-api-policy-et-etat-compris.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-257--qui-peut-lire-et-gestes-de-la-fiche"
tags: [api, front, biens, abilities, pistes, adr-0139]
---

## Objectif utilisateur

L'agent qui ouvre le bien d'un collègue n'y voit que les gestes qu'il peut faire, au lieu de boutons qui rendent 403.

## Contexte

Réf : **P257.03** du fichier de pistes.

ADR-0031 a retiré `properties.update_any` à l'agent. L'écran ne lisait que `properties.publish` et `properties.delete` :
« Modifier », « Dupliquer », les statuts et « Archiver » restaient offerts sur le bien d'un collègue. Le bien n'avait
aucune aptitude à lire pour ces gestes.

## Contraintes strictes (métier)

- ADR-0139 : une aptitude dit « possible maintenant pour ce lecteur », policy et état compris ; une liste ne la sert que
  demandée (§ 5).
- Aucun droit ne change ; ne disparaissent que des gestes que l'API refuse toujours.
- Qui lit le bien en lit les photos (TCK-587, M1) : « Médias » reste, sans gestes.
- Le nombre de requêtes de la liste ne dépend pas du nombre de biens.

## Delta à produire

- [x] `GestesDuBien` : `update`, `duplicate`, `change_status`, `make_available`, `archive`, `publish`, `unpublish`, `delete`.
- [x] `PropertyController::publish` et `destroy` relisent les prédicats d'état de ce module.
- [x] `abilities` sur la fiche ; `include=abilities` sur `GET /api/properties`, demandé par les deux modes de la liste.
- [x] Front : `gestesDuBien()` lue par les deux menus ; `useGestesDuBien` retiré ; « Publier l'annonce » de la ligne lit
  `abilities.publish`.
- [x] Fiche : section « Édition », « Modifier » et « Compléter » de l'aperçu réservés à `abilities.update`.

## Critères d'acceptation

- [x] AC1 — Pour l'admin, l'agent et le bailleur, chaque aptitude est égale au verdict de la route du geste, sur la fiche
  et dans la liste.
- [x] AC2 — L'agent sur le bien d'un collègue ne se voit offrir que « Publier ».
- [x] AC3 — Une section de menu vide n'a ni titre ni séparateur ; un menu vide n'a pas de bouton.
- [x] AC4 — `?tab=edit` sans droit retombe sur l'aperçu ; « Médias » montre les photos sans envoi, ordre ni suppression.
- [x] AC5 — La liste publique ne porte aucune aptitude.

## Hors périmètre

- Le quota d'annonces et les coordonnées manquantes : l'écran les explique au refus, l'appelant peut les lever sur place.
- La barre d'actions groupées : elle se juge sur la capacité du profil actif, puis bien par bien par l'API.
- La barre du téléphone : TCK-3131.

## Notes d'implémentation

- La policy ne dépend que de l'agence du bien et de « le lecteur en est-il le titulaire » : un verdict par couple sert
  toute la page. Jugé bien par bien, une page de 20 biens passe de 72 à 540 requêtes ; l'amorce du résolveur ramène
  ces 72 à 55.
- Les biens de la page sont relus par leur clé : sous `fields[properties]=id,title`, ni l'agence ni l'état ne sont là.
- `archive` est faux sur un bien archivé alors que l'API réarchiverait sans refus : l'écran n'a ainsi pas de statut à lire.
- Le test joue la route de chaque geste dans une transaction annulée, puis compare.
- Ablation : `make_available` sans `update`, `delete` sans l'état, verdict bien par bien, chacune rouge. Côté front,
  aptitudes ignorées par les menus, l'aperçu et les sections : dix cas rouges.
