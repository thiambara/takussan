---
id: TCK-3544
title: "Un bien sous bail proposé à un prospect dit son occupation"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3536, TCK-3479]
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-300--un-bien-loué-par-un-bail-en-vigueur-reste--disponible--et-en-ligne"
tags: [api, front, crm, lease, pistes]
---

## Objectif utilisateur

L'agent qui choisit des biens pour un prospect voit lesquels sont habités et jusqu'à quand, et son récapitulatif du matin n'annonce plus un logement loué.

## Contexte

Réf : **P300.10** du fichier de pistes. Le rapprochement ne jugeait que le statut du bien : un logement sous bail y était proposé comme libre, et le récapitulatif quotidien l'annonçait. Critère accordé : V7.

## Décision du porteur

> un bien sous bail reste dans le rapprochement avec les prospects, avec son occupation écrite à côté (« Occupé jusqu'au … », ou « Occupé » sans date de fin) ; le récapitulatif quotidien ne l'annonce pas tant que son bail n'est pas en préavis ; favoris et alertes du public suivent l'annonce, comme aujourd'hui ; à livrer après P300.01 ; tests : bien sous bail → proposé avec son occupation, absent du récapitulatif ; bail en préavis → présent ; bien libre → inchangé

## Hypothèses (mode sans humain)

- « Occupé » : un bail de location en vigueur et commencé ; un bail signé qui n'a pas commencé n'occupe pas encore, et ne s'écrit pas ici.
- La date est la fin effective du bail (`BauxEnCours::finEffective()`) : celle du préavis quand il y en a un.
- Le récapitulatif tait aussi un bien dont le prochain bail est signé : il n'est plus à relouer.
- Un bien à VENDRE habité reste annoncé : le bail n'empêche pas de le proposer à un acheteur.
- L'occupation ne s'écrit pas dans le message WhatsApp : la décision la montre à l'agent.
- Le wolof porte le texte français (langue en pause).

## Delta attendu

- [x] API : `GET /api/customers/{id}/matching-properties` rend `occupied` et `occupied_until` ; `BauxEnCours::occupesJusquAu()`, une requête par page.
- [x] API : `SendProspectMatchDigest` écarte un bien à louer dont le bail court sans préavis.
- [x] Front : « Occupé jusqu'au … » ou « Occupé », dans « Biens correspondants » de la fiche client et de la fiche d'une visite.

## Critères d'acceptation

- [x] Bien sous bail → proposé avec son occupation, absent du récapitulatif.
- [x] Bail en préavis → présent.
- [x] Bien libre → inchangé.
- [x] Bail sans terme → « Occupé ».

## Hors périmètre

- Favoris et alertes de recherche : ils suivent l'annonce, comme aujourd'hui (décision du porteur).
- `ProspectMatcher` : inchangé.

## Notes d'implémentation

- Ablation : la clause du récapitulatif, l'exception du préavis, celle de la vente, la condition « commencé », le champ servi ou chacun des deux affichages, retirés → rouge chaque fois ; remis, vert.
