---
id: TCK-4070
title: "Une fiche client, une visite ou une demande a toujours quelqu'un qui la suit"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#9-usercustomerrelationship"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-370--objets-qui-naissent-sans-responsable"
tags: [api, crm, visites, migration, pistes]
---

## Objectif utilisateur

Un membre de l'agence retrouve dans ses listes, et transmet à son départ, tout ce qu'il a créé ou pris en main.

## Contexte

Réf : **P370.01**, **P370.02**, **P370.03**, **P370.04** du fichier de pistes. Une fiche client créée à la main ou depuis une demande n'avait pas de référent, une visite confirmée pouvait rester sans agent, et une demande WhatsApp confiée à un membre ne suivait pas son départ.

## Décision du porteur (déléguée)

> Le créateur d'une fiche en est le référent tant que l'agence ne la confie pas à quelqu'un d'autre.
>
> Pris ailleurs à l'heure de la visite, le membre la confirme quand même : aucun refus nouveau.

## Contraintes strictes (métier)

- Le référent est toujours du personnel actif de l'agence de la fiche.
- La confirmation en lot n'attribue rien (TCK-2585).
- Les rappels d'une visite sans agent ne changent pas (TCK-1314).

## Delta à produire

- [x] `CustomerService::confier()` : relation `agent_client` principale à la naissance, appelée par la création et la conversion.
- [x] `GestesDeLaVisite::confirmer()` : une visite sans agent revient à qui la confirme seul, s'il est libre.
- [x] `AgentPortfolio` et `ErasedMemberPortfolio` : tous les canaux de demande.
- [x] Migration `2026_12_27_370010` : référent des fiches déjà là, réversible.

## Critères d'acceptation

- [x] AC1 — Fiche créée par un agent → dans `filter[referent]=me` et dans son portefeuille.
- [x] AC2 — Demande d'un agent convertie par un administrateur → l'agent est référent ; sans destinataire → l'administrateur.
- [x] AC3 — Visite sans agent confirmée → au confirmateur ; pris à cette heure → confirmée sans agent ; en lot → sans agent.
- [x] AC4 — Demande WhatsApp attribuée → inventoriée et libérée à l'effacement ; clic WhatsApp → inchangé.

## Hors périmètre

- Une fiche née de la candidature d'un client reste « sans référent » : l'agence la confie.
