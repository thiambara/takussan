---
id: TCK-3314
title: "Une agence suspendue ou un profil perdu ne ferme plus les gestes de la personne, loyer compris"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-276--gardes-tenues-par-une-liste-de-chemins-écrite-à-la-main"
tags: [back, suspension, profil-actif, garde, pistes]
---

## Objectif utilisateur

Que l'agent dont l'agence est suspendue, ou qui vient d'en être écarté, paie toujours son loyer, donne son préavis et garde ses favoris.

## Contexte

Réf : **P276.02**, **P276.06** du fichier de pistes. Deux listes répondaient différemment à la même question, « ce geste est-il à la personne ou à l'agence ? » : `EnsureAgencyWritable::WHITELIST` (423) et `ResolveActiveProfile::SANS_AGENCE` (409). La règle est celle des amendements du 2026-12-23 d'[ADR-0048](../../../adr/0048-effet-d-une-suspension-d-agence.md) et d'[ADR-0004](../../../adr/0004-profil-actif-resolu-par-middleware.md), déjà écrits.

## Décision du porteur

**P276.02** — « le verrou d'une agence suspendue juge l'agence de l'objet écrit quand la route le désigne, et celle du profil actif sinon ; les gestes de la personne passent toujours, par une liste unique partagée avec `ResolveActiveProfile` (P276.06) : compte, notifications, favoris, recherches enregistrées, marques personnelles d'un fil, routes publiques, ouverture d'un espace, acceptation d'une invitation ; payer son loyer, donner son préavis, signaler une panne chez soi et écrire dans son fil passent quand l'appelant en est le payeur, le locataire ou un participant à titre personnel ; toute écriture dans l'agence suspendue rend toujours 423 `agency.suspended`, le paiement du locataire excepté (§ 5) ; tests : la liste du constat, et le témoin des écritures d'agence ; spec : ADR-0048 § 3 et § 5, amendée par la session »

**P276.06** — « l'écriture sous un profil perdu lit la même liste de gestes de la personne que le verrou d'agence suspendue (P276.02) : favoris, recherches enregistrées, notifications, marques personnelles d'un fil, et, selon l'objet, son loyer, son préavis et ses conversations ; la règle d'accès de la route juge ensuite comme aujourd'hui ; toute autre écriture garde son 409 `profile.no_longer_active` ; garde : chaque route mutante authentifiée est rangée « personne » ou « agence », une route neuve non rangée est refusée par défaut et rougit ; à livrer avec P276.02 ; spec : ADR-0004, amendée par la session »

## Delta à produire

- [x] `GestesDeLaPersonne` : la liste unique, lue par les deux middlewares, à trois rangs (`personne`, `objet`, `agence`).
- [x] `AgenceDeLObjet` : l'agence de l'objet que la route désigne, par sa colonne ou par ce qui le porte.
- [x] `EnsureAgencyWritable` juge l'agence de l'objet, puis celle du profil actif ; le paiement par son payeur passe toujours.
- [x] Garde : `tests/fixtures/ecritures-rangees.txt`, le registre exact des écritures authentifiées et de leur rang.

## Critères d'acceptation

- [x] AC1 — Agence suspendue : payer et vérifier son loyer, préavis, message et marques d'un fil personnel, favori, recherche, panne chez soi, visite du site passent ; ouvrir un espace et accepter une invitation ne rendent pas 423.
- [x] AC2 — Profil perdu : les mêmes gestes passent, sauf la panne, qui garde son 409 comme toute autre écriture.
- [x] AC3 — Toute écriture dans l'agence suspendue rend 423, quel que soit le profil actif ; seul le payeur y paie.
- [x] AC4 — Le personnel de A et de B écrit dans B sous son espace de A suspendue.
- [x] AC5 — Une route mutante authentifiée non rangée rougit avec son adresse.

## Hors périmètre

- La panne sous un profil perdu : la décision de P276.06 et l'amendement d'ADR-0004 ne la nomment pas.
- « Rappelez-le-moi » et « Traité » : gestes de la boîte de pilotage, rangés `agence`.

## Notes d'implémentation

- **Effet à connaître** : le verrou juge désormais l'objet, qui que soit l'appelant. Un locataire sans aucun profil, dont l'agence est suspendue, reçoit 423 pour un préavis, une panne ou un message dans le fil de son bail, qui passaient. C'est la lettre de la décision (« toute écriture dans l'agence suspendue […], le paiement du locataire excepté ») et d'ADR-0048.
- Hypothèse : un fil sans bail, bien, intervention ni sujet n'est d'aucune agence, donc personnel. Rien en base ne dit plus.
- La console (`api/admin/*`) sort du verrou : jugé sur l'objet, « lever la suspension » se serait verrouillé lui-même.
- `LeasePaymentPolicy::pay` admet aussi le personnel et le bailleur : l'exception du paiement se juge sur le locataire seul.
- Un membre de deux agences qui vise la suspendue depuis l'autre reçoit 423 au lieu de 403 : `AgencySuspendedWriteLockTest` suit.
- Ablation : anciens middlewares → 27 rouges sur 32 ; cinq mutants (console verrouillée, objet non jugé, tout appelant payeur, tout participant personnel, sourdine retirée) → rouges.
