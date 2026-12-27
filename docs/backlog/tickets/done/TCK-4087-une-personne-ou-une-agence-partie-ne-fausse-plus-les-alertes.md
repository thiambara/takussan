---
id: TCK-4087
title: "Une personne ou une agence partie ne fausse plus les alertes ni les annonces"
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
    - "docs/features.md"
  models:
    - "docs/models-spec.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-387--listes-rangées-en-json-quand-la-personne-ou-lagence-citée-est-partie"
tags: [console, alertes, annonces, api, front, pistes]
---

## Objectif utilisateur

Une liste rangée en JSON ne prévient plus une personne partie, et une liste vidée se voit.

## Contexte

Réf : **P387.01**, **P387.02**, **P387.03** du fichier de pistes. Ces listes n'ont pas de clé étrangère : rien ne les tenait à jour quand un compte ou une agence partait.

## Décision du porteur (déléguée)

> Les destinataires partis sont écartés à l'envoi et nommés à l'écran, sans être remplacés par d'autres.

## Contraintes strictes (métier)

- Une liste vidée ne revient jamais à « tous ».
- Une adresse sans compte (boîte d'équipe) reste un destinataire.

## Delta à produire

- [x] `DestinatairesPartis` : adresses de comptes bloqués, supprimés ou retirés de la console.
- [x] `departed_emails` et `reaches_someone` dans la réponse des règles, lus par la table, le téléphone et le dialogue.
- [x] Code `alert_rule.no_recipient`.
- [x] Règles du segment d'une annonce : les agences déjà visées sont admises.

## Critères d'acceptation

- [x] AC1 — Accès retiré → plus d'envoi à cette adresse, l'écran la nomme.
- [x] AC2 — Règle active sans personne → 422 ; l'éteindre → 200.
- [x] AC3 — Annonce visant une agence supprimée → titre modifiable, public compté à 0.

## Hors périmètre

- Les alertes de seuil (P343.03, P343.04) et la vitrine (P343.06).
