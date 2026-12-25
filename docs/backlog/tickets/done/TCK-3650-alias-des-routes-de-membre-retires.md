---
id: TCK-3650
title: "Une seule route pour retirer un membre, une seule pour changer son rôle"
status: done
phase: P3
family: technique
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3644]
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-310--un-même-geste-servi-par-deux-routes"
tags: [back, equipe, routes, pistes]
---

## Objectif utilisateur

L'équipe qui garde l'API n'a qu'une porte à surveiller par geste sur un membre.

## Contexte

Réf : **P310.10** du fichier de pistes. `DELETE agencies/{a}/agents/{u}` servait la même méthode que `DELETE agencies/{a}/members/{u}`, et `PATCH agencies/{a}/members/{u}` la même que `PUT agencies/{a}/members/{u}/role`. Aucun écran n'appelle les deux alias.

## Delta à produire

- [x] Retirer les deux alias ; ils entrent dans `RETIREES` de `RoutesEnDoubleRetireesTest`, et le premier quitte `RESTENT`.
- [x] Leurs tests passent sur la route gardée ; `ecritures-rangees.txt` suit.

## Critères d'acceptation

- [x] AC1 — Les deux alias ne sont plus servis ; `DELETE members/{u}`, `PUT members/{u}/role` et `agents/invite` le restent.

## Hors périmètre

- Le code unique des refus de rôle : livré par TCK-3644.

## Reste à faire

- `DELETE /api/profiles/{p}` retire par le même service, mais ignore `open_invitations` et `revoke_share_links`, et rend 204 sans bilan. Il sert aussi une invitation sans compte, et `DeuxPortesDuRetraitTest` le garde.

## Notes d'implémentation

- Rouge avant retrait par `RoutesEnDoubleRetireesTest`, qui interroge le routeur.
