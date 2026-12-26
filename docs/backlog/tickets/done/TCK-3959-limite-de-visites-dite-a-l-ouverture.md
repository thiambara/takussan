---
id: TCK-3959
title: "La limite de trois visites se dit à l'ouverture de la demande, et une visite passée n'y compte plus"
status: done
phase: P2
family: full
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-339--refus-que-lapi-connaît-déjà-avant-létape-coûteuse"
tags: [back, front, visites, fiche-publique, pistes]
---

## Objectif utilisateur

Une personne qui a déjà trois visites en cours sur un bien les voit en ouvrant la demande, chacune à un clic de son annulation, au lieu de remplir un formulaire refusé à l'envoi. Une visite passée que l'agence n'a pas close ne la bloque plus.

## Contexte

Réf : **P339.06** du fichier de pistes. Mesuré par le mesureur : trois demandes 201, la quatrième 422 `visit.active_limit_reached`, dite après le jour, le moment et les coordonnées, sans lien vers les visites.

## Décision du porteur (déléguée)

à l'ouverture, pour un compte connecté, l'API rend ses visites qui comptent sur ce bien, par la règle même d'`assertQuota()`, fiche client comprise ; à trois, la boîte les montre avec un lien vers chacune, à la place du formulaire ; si cette lecture échoue, le formulaire reste ; le bandeau du refus gagne un lien vers « Mes visites » ; une visite dont l'heure de fin est passée ne compte plus dans les trois ; tests : trois visites à venir → pas de formulaire ; deux → formulaire ; deux à venir et une passée encore `confirmed` → formulaire et 201 ; un agent ne voit pas les visites des autres ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes

- Une seule règle pour l'écran et pour le refus, fiche client comprise.
- La route ne rend que les visites du compte, personnel compris.
- Lecture en échec ou en cours : le formulaire reste, l'API garde la limite.
- Sans compte, rien ne se lit et la limite ne joue pas, comme avant.

## Delta à produire

- [x] `VisitSchedulingService::visitesQuiComptent()`, lue par `assertQuota()` et par la route neuve.
- [x] `GET /api/public/properties/{slug}/my-visits` (compte connecté) : `max`, et pour chaque visite `id`, `status`, `scheduled_at`, `preferred_window`.
- [x] La boîte de demande : `LimiteAtteinte` à la place du formulaire ; le bandeau du refus mène à « Mes visites ».
- [x] Textes en `fr` et `en`, texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — trois visites à venir → les trois, avec leur lien, et pas de formulaire ; deux → le formulaire.
- [x] AC2 — deux à venir et une passée encore `confirmed` → 201 ; commencée mais pas finie, elle compte encore.
- [x] AC3 — un agent ne lit pas les visites des autres ; sans compte, 401.
- [x] AC4 — lecture en échec → le formulaire.
- [x] AC5 — refus `visit.active_limit_reached` → lien « Voir mes visites » ; un autre refus n'en porte pas.

## Notes d'implémentation

- Une demande par tranche (« l'après-midi ») n'a pas d'heure de fin : l'agent la fixe en confirmant. Hypothèse retenue : elle compte jusqu'au bout de son jour, à Dakar.
- La planification par le personnel passe par la même règle : une visite passée n'y bloque plus non plus.
- Pour un membre d'agence, « Voir mes visites » ouvre la liste des visites de l'agence, seul écran des visites de ce compte.
- Ablations : l'heure de fin ignorée → 3 rouges ; la limite et le lien du bandeau retirés de la boîte → 2 rouges.
- Non vérifié au navigateur.
