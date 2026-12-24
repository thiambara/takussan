---
id: TCK-3365
title: "« Booster » ne s'offre que sur un bien en ligne, et l'aide de la modération dit tous ses cas"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-279---publié---en-ligne---ce-que-disent-les-gestes-dun-bien-que-la-modération-ou-la-vérification-retient"
tags: [front, biens, boost, moderation, pistes]
---

## Objectif utilisateur

L'agent ne se voit pas offrir un achat que l'API refuse, et l'administrateur sait ce que fait « Modération obligatoire ».

## Contexte

Réf : **P279.09** du fichier de pistes, `validé (délégué)`, deux points sur quatre. Critère accordé : V7 (geste retiré, texte d'aide). ADR-0043 § 5 et son amendement du 2026-11-16 fixent la règle de modération.

## Décision du porteur (déléguée)

> deux points sur quatre. (1) Dans le menu « ⋯ » d'une ligne de la liste, « Booster » n'est offert que si le bien est en ligne (`is_online` vrai, servi par l'API) et que le lecteur détient `boost.spend` ; sans `is_online`, il n'est pas offert ; la fiche et l'achat ne changent pas. (2) L'aide de « Modération obligatoire » devient « Quand cette option est activée, une annonce doit être approuvée par un administrateur de l'agence avant d'être mise en ligne, même quand c'est un administrateur qui la publie : d'ici là, elle est « En attente de validation ». Une annonce en ligne dont le contenu affiché est modifié par un membre qui n'est pas administrateur est retirée du site jusqu'à une nouvelle approbation. » (`en` : « When this option is enabled, a listing must be approved by an agency administrator before it goes online, even when an administrator publishes it: until then, it is “Pending validation”. An online listing whose displayed content is changed by a member who is not an administrator is taken off the site until it is approved again. », texte français en `wo`) ; la règle de modération ne change pas. Tests : bien public en file → pas de « Booster » ; bien en ligne → « Booster » offert ; reste : `abilities.publish` et `make_available` faux sous le verrou de la plateforme, avec la phrase qui le dit, et le message qui mène à la file l'admin qui publie

## Reste à faire

- `abilities.publish` et `make_available` faux sous le verrou de la plateforme, avec la phrase qui le dit, et le message qui mène à la file l'admin qui publie.

## Contrat de données

`is_online` (`include=online`), que les deux modes de la liste demandent déjà.

## Delta à produire

- [x] Menu d'une ligne : « Booster » sous `is_online` vrai et la capacité `boost.spend`.
- [x] Aide de « Modération obligatoire » en `fr` et `en` ; `wo` porte le français.

## Critères d'acceptation

- [x] AC1 — Bien public en file : pas de « Booster ».
- [x] AC2 — `is_online` absent : pas de « Booster ».
- [x] AC3 — Bien en ligne : « Booster » offert.

## Hors périmètre

- La fiche du bien et l'achat d'une mise en avant.
- La règle de modération.

## Notes d'implémentation

- Le libellé `wo` de l'aide, déjà traduit, repasse au français : la décision le demande.
- Avant correctif : 6 rouges (deux cas, trois dispositions de la liste). Le retour à l'ancienne condition est ce même état.
- Écrans non ouverts au navigateur.
