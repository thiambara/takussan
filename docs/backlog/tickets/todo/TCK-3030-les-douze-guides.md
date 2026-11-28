---
id: TCK-3030
title: "Les douze guides de départ, en français et en anglais, relus et signés"
status: todo
phase: P1
family: applicatif
estimate: L
wave: 100
created: 2026-11-28
updated: 2026-11-28
depends_on: [TCK-3029]
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
tags: [seo, contenu, guides, juridique, decision-2026-11-28]
---
## Objectif utilisateur

Que les questions qu'un locataire, un acheteur ou un bailleur pose avant de s'engager au Sénégal aient une réponse
claire, exacte et datée sur Takussan ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 5, Annexe).

## Contrat de données

Douze fichiers par langue dans `takussan-web/content/guides/` (gabarit de TCK-3029) :

1. Louer à Dakar : caution, avance, commission, état des lieux
2. Le bail d'habitation au Sénégal : préavis, révision, encadrement des loyers
3. Acheter un terrain : titre foncier, bail, délibération — ce qu'il faut vérifier
4. Acheter depuis la diaspora : étapes, notaire, procuration, financement
5. Les frais d'un achat : notaire, enregistrement, droits
6. Les arnaques à la location et à l'achat : les signaux
7. Vérifier une agence ou un agent
8. Choisir son quartier à Dakar (renvoie vers les pages de lieu)
9. Location meublée et courte durée
10. Faire gérer son bien : la gestion locative
11. Rentabilité locative : le calcul
12. Glossaire de l'immobilier sénégalais

## Contraintes strictes (métier)

- **Rédigés par l'IA d'après les textes en vigueur, relus et signés par une personne** avant fusion : la PR ne se
  fusionne pas sans la relecture du porteur, qui est le relecteur nommé (`reviewedBy`).
- Les guides juridiques s'appuient sur la loi sénégalaise et citent leurs sources (textes, articles), sans marqueur
  « à relire » (comme les pages légales) ; un chiffre réglementaire (taux, délai) porte sa source et sa date.
- Aucun prix inventé : les prix viennent de l'indice (lien) ou ne sont pas donnés.
- Une promesse sur le produit ne dit que ce que le code fait.
- Pas de wolof (pause).

## Delta à produire

- [ ] Les vingt-quatre fichiers, avec leurs liens internes vers les lieux, les autres guides et les recherches.
- [ ] Une liste des sources juridiques consultées dans les notes du ticket.

## Critères d'acceptation

- [ ] AC1 — Les douze guides existent en `fr` et `en`, et la garde de TCK-3029 est verte.
- [ ] AC2 — Chaque affirmation réglementaire d'un guide juridique cite sa source.
- [ ] AC3 — Le porteur a relu et signé chaque guide (son nom en `reviewedBy`).

## Hors périmètre

- Le wolof ; d'autres guides (après la révision du panier à J+30).

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

_(à remplir par implementing-specs)_
