---
id: TCK-3030
title: "Les douze guides de départ, en français et en anglais, relus et signés"
status: doing
phase: P1
family: applicatif
estimate: L
wave: 100
created: 2026-11-28
updated: 2026-12-01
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

**Rédaction (2026-12-01)** — trois agents, onze guides (le premier, `louer-a-dakar`, vient de TCK-3029), fr et en, au
gabarit de TCK-3029 ; garde des guides verte (`src/lib/guides/__tests__/`, 42 tests). `reviewedBy` nomme le porteur :
**AC3 reste ouvert tant qu'il n'a pas relu chaque guide** — la PR ne se fusionne pas avant.

Ce que la règle « un chiffre réglementaire porte sa source » a produit : un chiffre n'est écrit que d'après un texte LU
(article et date) ; le reste est dans un encadré « À vérifier » qui nomme l'autorité (DGID, notaire, Conservation
foncière, mairie, Domaines, consulat). Aucun taux d'impôt sur les revenus fonciers n'est donné.

**Correction de `louer-a-dakar`** (relevée par la rédaction) : il disait la caution non fixée et la commission
négociable ; le décret n° 2023-382 (JO n° 7605, art. 1er) plafonne les deux pour un loyer ≤ 500 000 F CFA et interdit
le loyer d'avance. Réécrit en fr et en, aligné sur `bail-d-habitation`.

**Sources lues** (consultées le 2026-12-01 ; PDF de vie-publique.sn sauf mention) :
- COCC consolidé : art. 379-391, 457-472, 547-548, 553, 567-583 (et copie hse.ru pour comparaison).
- Loi n° 2014-03 ; décret n° 2023-382 du 24 février 2023, JO n° 7605 du 28 février 2023, en entier.
- Loi n° 2011-07 (régime de la propriété foncière) : art. 1-25, 40-45, 77-79 ; loi n° 2011-06 : art. 1-6.
- Loi n° 76-66 (Code du domaine de l'État) : art. 36-44 ; loi n° 64-46 (domaine national, JO 3692) : art. 1-9, 15.
- CGI (loi 2012-31, JO 6706) : art. 64-70, 173 (principe du barème, sans taux), 201, 291, 453, 468-470, 536-539, 674 ;
  loi 2015-06 (art. 472 nouveau) ; loi 2018-10 (JO 7082) : art. 74, 75, 78, 79, 82, 294.
- Décret 2012-396 (NICAD, FAOLEX) ; Acte uniforme OHADA sur le droit commercial général (2010) : art. 35, 36, 59 ;
  loi 82-07 : art. 1-4, 10, 12-14, 16 (OCR incomplet, abrogation non vérifiée) ; décret 2005-145.
- CNRF, *Document de politique foncière*, octobre 2016 ; bulletin ANSD T4 2025 (NINEA).
- Presse datée pour les arnaques : Seneweb 22/08/2025 ; Le Soleil 10/06/2025 ; Senego 09/03/2025, 26/08/2026,
  30/06/2026, 28 et 29/09/2026 ; Osiris 10/09/2026 ; AFD 27/12/2021 ; Au Sénégal 06/01/2022.

**Non lus, donc jamais affirmés en chiffre** : loi 81-21 ; décrets 77-527, 81-683, 2012-886, 2014-143, 2014-144,
72-1288 et son amendement de 2022 ; code des collectivités locales de 2013 ; l'arrêté de gel des loyers annoncé en
septembre 2026 ; les lois de finances après 2019 ; le barème des notaires ; la forme des procurations et la
légalisation consulaire ; tout texte sur la profession d'agent immobilier ; dri.gouv.sn (hors ligne).

**Date de la loi 2014-03** : adoptée le 15 janvier 2014, datée du 22 janvier par le JO 7605 et le décret (retenu),
« du 03 février 2014 » par vie-publique.sn.

## Reste sur dev

**AC3 — la relecture du porteur, guide par guide.** Les douze guides sont fusionnés sur `dev` à la demande du porteur
(« merges tous les PRs au vert », 2026-12-01) AVANT sa relecture : `reviewedBy` porte son nom, mais il ne les a pas encore
relus. `dev` ne déploie rien ; la relecture se fait avant toute promotion vers `preview`, et le ticket passe à `done`
quand chaque guide est relu (corrections comprises).
