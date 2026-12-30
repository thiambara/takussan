---
id: TCK-3295
title: "Radar : l'aperçu dit les places restantes de l'espace, et l'espace des mandats se juge à la saisie"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
  adr:
    - "docs/adr/0079-la-publication-sous-mandat-takussan.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-265--publication-pour-lannonceur-et-mandat-du-radar"
tags: [api, web, radar, pistes, adr-0079]
---

## Objectif utilisateur

L'opérateur sait, avant de confirmer, combien d'annonces l'espace peut encore recevoir, et ne peut pas désigner un espace des
mandats où rien ne se publierait.

## Contexte

Réf : **P265.09** du fichier de pistes.

Le quota de l'espace ne se découvrait qu'à la confirmation (422 `quota.listings_exceeded`), sous mandat comme en publiant dans un
compte existant. Le réglage `radar.mandate_agency_id` acceptait tout entier positif.

## Décision du porteur

> (1) les aperçus de la publication sous mandat et de « publier pour lui » donnent les places restantes de l'espace et bloquent quand la sélection les dépasse, avec un texte qui nomme l'espace concerné (celui des mandats ou celui de l'annonceur) ; le refus à la publication ne change pas ; (2) le réglage `radar.mandate_agency_id` refuse en 422 à la saisie une agence inconnue, ou que `RadarMandate::space()` n'accepterait pas (règle de P265.03) ; tests : quota atteint, une place pour deux annonces, chaque agence refusée

## Contrat de données

- `GET /api/admin/radar/advertisers/{id}/publication-preview` : `account.listings_remaining` et `mandate.listings_remaining`,
  entier ≥ 0, ou `null` quand rien ne borne l'espace (aucune limite, aucun espace encore).
- `PATCH /api/admin/settings` : 422, erreur sous la clé `radar.mandate_agency_id`.

## Contraintes strictes (métier)

- Les places se comptent par le lecteur que le refus emploie (`QuotaResolver::listingUsage()`), jamais par un second compte.
- L'espace se juge par une seule règle, partagée par `RadarMandate::space()` et la saisie du réglage. `0` (aucun) reste accepté.
- Le refus de la publication ne change pas : l'écran n'est pas la garde.

## Delta à produire

- [x] `QuotaResolver` : les places restantes ; `RadarPublisher::preview()` et `RadarMandate::preview()` les rendent.
- [x] `RadarMandate` : la règle de l'espace, lisible pour un identifiant ; `PlatformSettingService` l'applique à la saisie.
- [x] Console : places restantes dites pour chaque espace borné ; le geste concerné se ferme quand la sélection les dépasse.
- [x] Textes `fr` et `en` (`wo` : le texte français).
- [x] Tests dans `RadarMandateTest` (réglage compris), `RadarPublishTest`, et ceux de l'écran de publication.

## Critères d'acceptation

- [x] AC1 — Espace plein : l'aperçu rend 0 place, sous mandat et dans un compte existant ; la publication rend toujours 422
  `quota.listings_exceeded`.
- [x] AC2 — Une place pour deux annonces : le geste est fermé, le texte nomme l'espace concerné ; en décocher une le rouvre.
- [x] AC3 — Le quota d'un espace ne ferme pas la publication dans l'autre.
- [x] AC4 — Agence inconnue, suspendue, inactive, jamais vérifiée, soumise à validation, sans administrateur principal ou
  d'administrateur supprimé ou bloqué : 422 à la saisie, valeur inchangée. Un espace valable et `0` passent.

## Hors périmètre

- Le texte du refus `quota.listings_exceeded` à la publication, qui nomme l'espace de l'annonceur même sous mandat.
- Un espace déjà désigné qui cesse ensuite de convenir : l'aperçu le dit (TCK-3197).

## Notes d'implémentation

- L'aperçu ne connaît pas la sélection : l'API donne le nombre, l'écran ferme le geste, comme pour le plafond de photos. Aucun
  code `blocking` neuf, même à zéro place.
- `RadarMandate::usableSpace()` est statique : `RadarMandate` dépend déjà de `PlatformSettingService`, qui l'appelle à la saisie.
- Un compte à créer rend `null` : son espace n'existe pas encore, et naît sans abonnement, donc sans borne.
- Le message du 422 vient de l'API (`errors.setting.mandate_space_unusable`) : le récapitulatif des paramètres affiche la prose
  du serveur, il n'a pas de table de codes.
- Ablations : places rendues nulles (1 rouge dans chaque classe), règle retirée de la saisie (8 rouges), seuil de l'écran
  retiré (5 rouges), places d'un espace jugées sur l'autre (3 rouges).
