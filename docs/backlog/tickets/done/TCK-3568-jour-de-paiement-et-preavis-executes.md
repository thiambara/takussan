---
id: TCK-3568
title: "Le contrat et la fiche d'un bail disent le jour de paiement et le préavis qu'il exécute"
status: done
phase: P1
family: back
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-304--réglages-dagence-que-seul-lécran-applique-à-la-création"
tags: [api, lease, contract, pistes]
---

## Objectif utilisateur

Le locataire et l'agence lisent, au contrat et sur la fiche, le jour où le loyer est dû et le préavis à respecter, même quand personne ne les a saisis.

## Contexte

Réf : **P304.06** du fichier de pistes. Un bail sans jour de paiement ni préavis échoit au 1er et exige 30 jours, mais son contrat imprimait « Jour de paiement — » et sa fiche rendait deux valeurs vides. ADR-0042 § 1 : « Le contrat imprime tout ce que le bail exécute ».

## Hypothèses (mode sans humain)

- Une vente garde ses valeurs vides : elle ne prévoit ni loyer mensuel ni départ, et sa fiche ne doit pas gagner un préavis (classement du mesureur).
- Les listes rendent la colonne telle quelle : avec des champs choisis, une colonne non lue ne se distingue pas d'une colonne vide, et la résoudre afficherait un faux « 1 ».

## Delta à produire

- [x] `LeaseDefaults::jourDePaiement()`, lue par l'échéancier, le contrat et le détail du bail.
- [x] `GET /api/leases/{id}` rend `notice_period_days` par `EarlyTerminationService::resolveNoticeDays()`.
- [x] Tests : `LeaseContractTermsTest` (3 cas).

## Critères d'acceptation

- [x] Colonnes vides : contrat « 1 » et « 30 jour(s) (1 mois) », détail 1 et 30, première échéance au 1er.
- [x] Valeurs négociées : rendues telles quelles.
- [x] Vente : ni jour ni préavis ajouté.
- [x] La base garde ses colonnes vides ; aucune échéance ne change.

## Hors périmètre

- Reprendre les réglages de l'agence à la création (P304.01, P304.02).
- Les contrats déjà figés : leurs octets signés ne changent pas.

## Notes d'implémentation

- Ablation, une à une : la ligne du contrat, le jour puis le préavis de la fiche, l'exception de la vente (fiche, puis contrat), le jour lu par l'échéancier → rouge chaque fois ; remis, vert.
- Le contrat d'une vente imprimait déjà « 30 jour(s) » de préavis : inchangé ici.
- Aucun changement au front : ses cartes affichent déjà le jour et le préavis dès que l'API les rend.
