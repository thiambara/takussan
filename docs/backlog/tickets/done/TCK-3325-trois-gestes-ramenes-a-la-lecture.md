---
id: TCK-3325
title: "Supprimer sa propre fiche, lire sa pièce de profil, modifier une visite : la policy suit la règle réelle"
status: done
phase: P1
family: securite
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
    - "docs/features.md#110-documents--contrats"
  models:
    - "docs/models-spec.md#22-document-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-273--écrire-sans-pouvoir-lire--gestes-plus-larges-que-view"
  adr:
    - "docs/adr/0099-le-coffre-de-documents-la-liste-suit-la-lecture.md"
tags: [api, autorisation, crm, documents, visites, pistes]
---

## Contexte

Réf **P273.08**. Trois gestes étaient plus larges, ou plus étroits, que la lecture : le sujet d'une fiche client la
supprimait sans pouvoir la lire ; le bailleur ne lisait pas sa pièce de profil si un autre l'avait téléversée ;
`PropertyVisitPolicy::update` disait oui à des personnes que le module des gestes refuse.

## Décision du porteur

> le sujet d'une fiche client ne peut pas la supprimer ; le bailleur titulaire lit sa propre pièce de profil, même téléversée par un autre ; `PropertyVisitPolicy::update` est ramené à `agitPourLeBien` ; tests : un par cas, plus un témoin inchangé (autre auteur de fiche, autre bailleur, agent en place) ; spec : ADR-0099, amendée par la session

## Critères d'acceptation

- [x] Le sujet d'une fiche ne la supprime pas, qu'il en soit l'auteur ou tienne `crm.view_all` ; l'auteur d'une autre
  fiche la supprime toujours.
- [x] Le bailleur titulaire lit, liste et partage sa pièce de profil, quel qu'en soit le téléverseur ; un autre bailleur
  et le personnel prennent toujours 403.
- [x] `PropertyVisitPolicy::update` = `agitPourLeBien` ; l'agent en place n'y perd rien.

## Notes d'implémentation

- Resserrer `update` fermait aussi la confirmation au bailleur à qui l'agence la confie (TCK-2849) : confirmer passait
  par `update`. Le geste a maintenant sa propre ability, `confirm`. Une ablation qui le remet sous `update` rougit.
- Le code du refus (`codeDuRefus`) : `visit.staff_only` à qui lit la visite, `http.forbidden` sinon. Le bailleur dont le
  profil est en attente passe ainsi du premier au second ; le statut reste 403, et son test est aligné.
- Sous impersonation, une pièce de profil reste refusée à tous.
