---
id: TCK-3462
title: "Les guides ne promettent au bailleur et au visiteur que ce que Takussan fait"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3029]
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
  adr:
    - "docs/adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-280--guides-publics--ce-quils-disent-de-takussan-face-au-code"
tags: [front, guides, contenu, pistes]
---

## Objectif utilisateur

Un bailleur, un acheteur ou un locataire qui lit un guide trouve sur Takussan ce que la phrase et le lien annoncent.

## Contexte

Réfs : **P280.01**, **P280.05**, **P280.06**, **P280.07** du fichier de pistes. Même cause (une phrase de guide que le code dément ou tait) et même correctif (le texte, en `fr` et en `en`) : un seul ticket. Critère accordé : V7.

## Décision du porteur

P280.01 :

> la règle d'envoi ne change pas, la phrase si : « **Le relevé de gérance** se lit et se télécharge dans votre espace, par bien et consolidé, en PDF ou en CSV, avec le **reste à vous verser**. Le premier du mois, un avis vous prévient si un loyer a été encaissé le mois précédent » ; `en` : « **The management statement** can be read and downloaded in your space, per property and consolidated, as PDF or CSV, with the **amount still owed to you**. On the first of the month, a notice tells you if rent was collected the month before » ; dans les deux langues du guide, sans signature neuve (P280.03) ; `docs/features.md` aligné en session après livraison

P280.05 :

> le guide ajoute le troisième cas, sans toucher à la publication : « une agence peut ne pas avoir encore été vérifiée, ou avoir perdu la mention, par exemple quand la pièce de son dirigeant expire : l'absence de la mention ne signifie pas qu'il y a fraude, mais elle ne dit pas non plus que l'agence a été contrôlée », et l'équivalent `en` proposé par le délégué ; dans les deux langues du guide, sans signature neuve (P280.03)

P280.06 :

> « **L'état des lieux** se fait pièce par pièce, avec photos, et se signe par le locataire et par vous, ou par l'agence en votre nom, au titre du mandat ; à la seconde signature, vous recevez un lien vers le PDF, et vous pouvez le contester », et l'équivalent `en` proposé par le délégué ; dans les deux langues du guide, sans signature neuve (P280.03)

P280.07 :

> les six corrections de texte et de lien recommandées par le délégué : jour et plafond « réglés par l'agence », paiement en ligne « si votre agence l'a activé », lien du titre foncier vers les terrains ou les maisons, pas d'indice cité pour un séjour, `/places/dakar/rent` dans `louer-a-dakar`, « Agence vérifiée » dite par une icône sur l'annonce ; dans les deux langues du guide, sans signature neuve (P280.03) ; le rappel automatique de relecture est écarté

## Hypothèses (mode sans humain)

- L'attestation annuelle « se télécharge de la même façon » (« s'obtient » avant) : posée après la phrase de l'avis, l'ancienne tournure pouvait se lire « par un avis ».
- `updated` passe au 2026-12-24 pour chaque guide touché : c'est la date du texte. Aucune relecture n'est affirmée (P280.03).
- Titre foncier : deux liens, terrains et maisons. Les deux types portent le champ (`field-matrix.ts`).

## Delta à produire

- [x] `gestion-locative`, `verifier-une-agence`, `acheter-depuis-la-diaspora`, `location-meublee-et-courte-duree`, `louer-a-dakar`, en `fr` et en `en`.
- [x] `garde-des-guides.test.ts` : les phrases retenues sont là, les anciennes n'y sont plus ; trois règles sur les liens.

## Critères d'acceptation

- [x] AC1 — Les phrases du porteur sont dans les deux langues.
- [x] AC2 — Tout lien filtré par `title_type` nomme un type de bien pour lequel le formulaire demande le titre.
- [x] AC3 — Le guide du séjour ne renvoie plus à l'indice, celui de la location à Dakar mène à `/places/dakar/rent`.

## Hors périmètre

- Le rappel automatique de relecture (écarté par le porteur) ; la signature des guides (P280.03, TCK-3466).
- `docs/features.md`, que la session aligne après livraison.

## Notes d'implémentation

- Rouge avant correctif : 15 cas sur 15 neufs, chacun sur la phrase ou le lien visé ; verts ensuite. Les textes étant l'objet du test, ce rouge vaut ablation.
- La règle AC2 lit `isFieldRelevant` : si le formulaire cesse de demander le titre d'une maison, le guide rougit.
