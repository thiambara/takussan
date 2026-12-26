---
id: TCK-3812
title: "La photo d'un état des lieux suit sa pièce et son élément renommés, jusqu'au PDF"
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
    - "docs/features.md#19-état-des-lieux--inventaires"
  models:
    - "docs/models-spec.md#24-inventory-"
  adr:
    - "docs/adr/0153-une-ecriture-concurrente-porte-ce-qu-elle-a-lu-ou-ce-qu-elle-change.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-330--écritures-dapi-qui-remplacent-une-liste-entière-sans-juger-la-version-lue"
tags: [back, front, etat-des-lieux, pdf, pistes]
---

## Objectif utilisateur

Un agent renomme ou retire une pièce d'un état des lieux sans que ses photos disparaissent du document que les parties signent.

## Contexte

Réf : **P330.02** du fichier de pistes. Une photo n'était rattachée à sa pièce que par le nom copié à l'envoi. Renommée, la pièce perdait ses photos au PDF, et ses états d'entrée à la sortie.

## Décision du porteur (déléguée)

> chaque pièce et chaque élément d'un état des lieux en brouillon porte un identifiant stable, que la photo garde ; le nom reste le repli pour les photos et les brouillons d'avant ; un renommage garde donc la photo, à l'écran, au récapitulatif et au PDF, et l'entrée se rapproche de la sortie par cet identifiant, à défaut par le nom ; une photo dont la pièce a été retirée s'imprime dans une rubrique « Autres photos » et n'est jamais supprimée d'office ; un état des lieux déjà soumis à signature ou signé n'est pas réécrit et ses empreintes ne changent pas ; une commande en lecture seule compte ceux dont une photo n'a plus de pièce ; tests : photo puis renommage → une image dans sa pièce ; pièce retirée → la photo sous « Autres photos » ; état des lieux signé avant → mêmes empreintes ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `rooms.*.id` et `rooms.*.elements.*.id` : rendus partout où `rooms` est rendu ; facultatifs à l'écriture, posés par le serveur s'ils manquent.
- `POST …/room-photos` : `room_id` et `element_id`, à défaut `room_name` et `element_label`.
- `room_photos.*.room_id`, nul pour le groupe d'une pièce disparue ; `room_photos.*.photos.*.element_id`.
- `php artisan inventories:count-orphan-photos` : lecture seule.

## Contraintes strictes (métier)

- Aucune photo n'est supprimée d'office.
- Un état des lieux sorti du brouillon avant ce ticket n'est pas réécrit : ni `rooms`, ni ses empreintes, ni le document rendu.
- La commande n'imprime ni nom de pièce, ni adresse, ni partie.

## Delta à produire

- [x] `App\Services\Inventory\IdentiteDesPieces` : l'identifiant, sa déduction du nom, le rattachement d'une photo.
- [x] Création, enregistrement et soumission d'un brouillon ; reprise de l'entrée par la sortie ; ressource ; PDF et rubrique « Autres photos ».
- [x] Parcours de terrain, récapitulatif et fiche : photos par identifiant.
- [x] Commande `inventories:count-orphan-photos`.

## Critères d'acceptation

- [x] AC1 — Photo puis renommage de la pièce et de l'élément : une image dans sa pièce, à l'écran, au récapitulatif et au PDF.
- [x] AC2 — Pièce retirée : la photo reste, et s'imprime sous « Autres photos ».
- [x] AC3 — État des lieux signé avant : mêmes `rooms`, mêmes empreintes, même document.
- [x] AC4 — Une sortie renommée garde ses états et sa photo d'entrée, même quand l'entrée est d'avant.
- [x] AC5 — Un brouillon d'avant garde sa photo au premier renommage.

## Hors périmètre

- Que faire des états des lieux déjà signés que la commande compte : à décider une fois le compte connu.
- N'envoyer que les pièces touchées (P330.01, laissée au porteur).
- Montrer « Autres photos » sur la fiche à l'écran.

## Notes d'implémentation

- L'identifiant d'une pièce d'avant se **déduit** de son nom, par la même fonction pour la pièce, la photo et l'entrée reprise. Lire ne l'écrit donc jamais, alors que `rooms` entre dans les deux empreintes.
- Hypothèse : un état des lieux figé sans identifiant garde le PDF d'avant, sans « Autres photos ». La décision demande seulement de les compter. La soumission pose les identifiants tant que l'état des lieux est un brouillon, et c'est ce qui sépare les deux cas.
- Une photo qui porte un identifiant ne se rapproche jamais par le nom : une pièce neuve du même nom n'hérite pas des photos de celle qui est partie.
- L'empreinte figée couvre aussi `room_id`, quand la photo en a un : le nom ne dit plus à lui seul la pièce.
- Texte ajouté en plus de la décision : la mention d'une photo illisible sous « Autres photos », calquée sur celle d'une pièce.
- Ablations : photo rattachée par nom, 3 rouges ; document d'avant traité comme un neuf, 1 rouge ; front rattaché par nom, 1 rouge. Sur le code d'avant, 9 des 10 tests rougissent ; le dixième garde ce qui ne doit pas changer.
