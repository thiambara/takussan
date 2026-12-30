---
id: TCK-3626
title: "La commission d'un bail se saisit à la création et sur un brouillon"
status: done
phase: P1
family: front
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3624]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-304--réglages-dagence-que-seul-lécran-applique-à-la-création"
tags: [web, lease, commission, pistes]
---

## Objectif utilisateur

L'agence qui vend ou loue un bien depuis l'écran enregistre sa commission, et le négociateur retrouve sa part au grand livre.

## Contexte

Réf : **P304.04** du fichier de pistes. Aucun écran n'envoyait `commission_amount` : une vente à 50 000 000 F dans une agence à 8 % naissait sans commission et sans ligne au grand livre, alors que le formulaire affichait « Commission 8 % ». Figée à l'activation (`lease.commission_locked`), elle ne se rattrapait plus. ADR-0049 § 2 veut un montant saisi, ou le prix d'une vente × le taux.

## Décision du porteur

> un champ « Commission » pour le personnel, à la création et sur un brouillon : prérempli sur une vente par prix × taux de l'agence, vide et demandé sur une location, où 0 se saisit ; le taux de l'agence ne se recopie pas sur une location ; la mention « Commission 8 % » ne reste que là où elle est vraie ; tests : vente créée par le corps du formulaire → commission et ligne au grand livre, location sans montant → demandé, bailleur → champ absent ; texte français en `wo` ; spec : ADR-0049 § 2, écrite ou amendée par la session

## Hypothèses (mode sans humain)

- « Le personnel » : ceux que l'API laisse fixer la commission. Elle ne rend `agency_commission_rate` qu'à eux ; la présence de la clé ouvre le champ, au bailleur il est absent.
- « Demandé » est une exigence de l'écran de création, pas de l'API : un bail créé sans commission par une autre voie reste admis.
- Sur une vente dont l'agence n'a pas de taux, le champ est vide et demandé aussi, 0 compris : sans quoi l'oubli que la piste décrit se reproduirait.
- Sur un brouillon, le champ vide d'une location ne bloque pas la correction des autres termes.
- La mention du taux est vraie sur une location, dont les reversements le retiennent : elle y reste, nommée « Commission de gestion » comme sur le reste du site, pour ne pas se confondre avec le champ. Elle quitte les ventes.

## Delta à produire

- [x] Champ « Commission » dans `CreateLeaseForm`, avec son schéma pour le personnel et sa ligne au récapitulatif.
- [x] Le même champ dans « Modifier les termes ».
- [x] `commissionDeVente()` : prix × taux, arrondi à la devise.
- [x] Textes `fr` et `en`, `wo` en français.

## Critères d'acceptation

- [x] AC1 — Vente : préremplie, elle suit le prix tant qu'on ne la saisit pas et part avec le bail.
- [x] AC2 — Ce corps crée une vente qui porte 4 000 000 F et une ligne au grand livre à l'activation.
- [x] AC3 — Location : vide, demandée, 0 accepté ; le taux n'y est pas recopié.
- [x] AC4 — Bailleur : ni champ, ni taux, rien n'est demandé.
- [x] AC5 — Brouillon : saisie sur une location ; proposée sur une vente qui n'en a pas ; une commission dite, 0 compris, est gardée.

## Hors périmètre

- **ADR-0049 § 2** : la décision en confie l'écriture à la session ; `docs/adr/` est fermé à l'implémenteur.
- Le panneau « Nouveau bail » d'une candidature ne demande pas la commission (P304.01) ; elle se saisit ensuite sur le brouillon.
- Le négociateur (`agent_id`), que l'écran ne propose toujours pas.

## Notes d'implémentation

- La commission préremplie est posée comme valeur **par défaut** du champ (`resetField`) : `react-hook-form` recalcule les champs modifiés à chaque frappe, et un simple `setValue` la faisait passer pour saisie, donc figée et gardée dans le brouillon.
- Quatre classes de tests qui ne parlent pas de commission créent désormais leur bail au nom du bailleur (sans `agency_commission_rate`), au lieu de saisir chacune un 0.
- Ablations, toutes rouges : l'exigence du personnel, le taux recopié sur une location, la mention sur une vente, la remise à vide au changement de bien, le champ montré à tous (création et brouillon), la commission déjà dite réécrite.
