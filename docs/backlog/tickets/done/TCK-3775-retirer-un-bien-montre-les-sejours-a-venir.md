---
id: TCK-3775
title: "Retirer un bien montre les séjours et les demandes encore ouverts"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-327--bien-vendu-archivé-ou-indisponible-avec-des-engagements-ouverts"
tags: [api, front, properties, bookings, pistes]
---

## Objectif utilisateur

L'agence qui retire un bien voit ce qui y est encore engagé avant de confirmer.

## Contexte

Réf : **P327.04** du fichier de pistes. TCK-3542 n'ouvrait la liste que pour « Loué » et « Vendu », et n'y mettait aucun séjour.

## Décision du porteur

> `open-requests` rend aussi les séjours en attente ou confirmés non terminés, avec leurs dates ; le dialogue s'ouvre toujours pour « Loué », « Vendu » et « Archivé », et pour « Indisponible » et « En maintenance » seulement s'il y a quelque chose à montrer ; un séjour en attente se refuse depuis la liste ; un séjour confirmé s'y lit avec un lien vers sa fiche et ne s'annule pas ici ; rien n'est coché ni annulé d'office ; tests : séjour confirmé à venir → servi, sans case ; séjour terminé → absent ; « En maintenance » sans rien d'ouvert → geste direct ; textes en `fr` et `en`, texte français en `wo`

## Hypothèses (mode sans humain)

- « Quelque chose à montrer » se juge au clic, par la lecture `open-requests` ; si elle échoue, le dialogue s'ouvre et le dit, au lieu de laisser partir le geste.
- Un séjour confirmé n'est rendu qu'à qui peut voir la réservation.
- Quand seuls des séjours confirmés restent, l'aide ne propose pas de cocher : elle dit que le séjour s'annule depuis sa fiche.

## Delta attendu

- [x] API : `DemandesOuvertes` rend les séjours en attente ou confirmés non terminés, avec leurs dates ; `gesture` nul pour ce qui ne se clôt pas d'ici.
- [x] Front : `PasserLeBienDialog` couvre « Archivé », « Indisponible » et « En maintenance » ; `SondeDesDemandes` laisse directs les deux derniers quand rien n'est ouvert.

## Critères d'acceptation

- [x] Séjour confirmé à venir → servi, sans case, avec le lien de sa fiche.
- [x] Séjour terminé → absent.
- [x] « En maintenance » sans rien d'ouvert → geste direct ; avec un séjour → dialogue.
- [x] « Archivé » → dialogue toujours.
- [x] Rien n'est coché ni annulé d'office.

## Hors périmètre

- Le lot de la liste des biens garde sa confirmation simple (TCK-3773).

## Notes d'implémentation

- Le dialogue garde désormais le focus pendant l'envoi (`enAttente`) : il sort du relevé de `attente-focalisable.test.tsx`.
