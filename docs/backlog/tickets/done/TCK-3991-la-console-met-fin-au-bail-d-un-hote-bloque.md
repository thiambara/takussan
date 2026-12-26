---
id: TCK-3991
title: "La console met fin au bail d'un hôte particulier bloqué, que personne d'autre ne peut terminer"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-345--effacement-décidé-par-la-plateforme-sur-un-compte-qui-ne-peut-plus-agir"
tags: [api, front, baux, rgpd, console, notifications, pistes]
---

## Objectif utilisateur

Un hôte bloqué dont le bail n'a pas de fin peut être effacé, et son locataire sait quand son bail s'arrête.

## Contexte

Réf : **P345.02** du fichier de pistes. L'hôte `individual` bloqué ne pouvait plus terminer son bail, la plateforme non plus, et son agence ne reçoit pas d'autre administrateur : l'effacement restait refusé sans fin. Décision d'architecture : ADR-0048, amendement du 2026-12-26, point 2.

## Décision du porteur

> la console met fin au bail d'un hôte `individual` bloqué, quand personne d'autre ne peut agir du côté du bailleur : geste du seul `super_admin`, second facteur, motif obligatoire, journal ; la fin tombe au terme du préavis prévu au bail, sans pénalité pour le locataire, qui est prévenu avec la date ; la caution et les sommes dues ne changent pas ; l'effacement attend cette fin ; une agence qui garde un administrateur ou un bailleur actif n'offre pas ce geste ; amendement d'ADR-0048 ; tests : hôte bloqué, bail sans fin → geste 200, locataire prévenu, bail terminé au terme, effacement 202 ; hôte actif, ou agence avec personnel → 403 ; sans motif → 422 ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- Geste du seul `super_admin`, second facteur récent, motif obligatoire, journal.
- Fermé dès que quelqu'un peut agir du côté du bailleur : hôte actif, administrateur ou agent joignable, agence `standard`.
- Aucune indemnité pour le locataire ; ni la caution encaissée ni les sommes dues ne changent.

## Delta à produire

- [x] `POST /api/admin/leases/{lease}/end` : `FinDeBailParLaConsole` pose un préavis au terme prévu par le bail (30 jours à défaut), sans indemnité ; `ConfirmEarlyTerminationsJob` clôt le bail à cette date.
- [x] Avis `lease.ended_by_platform` au locataire, même sans compte, avec la date.
- [x] `PartieDeLaRupture::PLATEFORME` : la fiche du bail dit « Décidée par Takussan », plus « par l'agence ».
- [x] Le refus d'effacement offre le geste (`end_lease_by_console`) avec sa date, ou dit la fin attendue (`await_lease_end`) ; bouton et dialogue dans la console.
- [x] Textes `fr` et `en`, texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — Hôte bloqué, bail sans fin → 200, bail en préavis au terme prévu, terminé à cette date, puis effacement 202.
- [x] AC2 — Bail à terme lointain et indemnité prévue → aucune indemnité, aucune facture.
- [x] AC3 — Le locataire, avec ou sans compte, reçoit la date ; jamais le motif de l'opérateur.
- [x] AC4 — Hôte actif, agence avec un agent, agence `standard`, vente → 403 `lease.console_end_not_open`.
- [x] AC5 — Sans motif → 422 ; `support` ou sans second facteur → 403.
- [x] AC6 — Bail qui finit avant le terme du préavis → 422 : il expire seul, et le refus d'effacement dit sa date.

## Hors périmètre

- Une vente signée d'un hôte bloqué : la décision parle d'un bail, d'un locataire et d'un préavis.
- Un bail en attente de signature d'un hôte bloqué : il retient l'effacement et aucun geste de la console ne le ferme.

## Notes d'implémentation

- Le motif de l'opérateur ne va pas dans `early_termination_reason`, que le locataire lit sur la fiche : il reste au journal (`super_admin_lease_ended`).
- L'avis ordinaire du préavis dépend d'une préférence et ne joint qu'un compte : la console envoie le sien à la place.
- `PartieDeLaRupture` reconnaît l'agence à un profil, clos compris ; un auteur sans lien avec le bail est la plateforme.
- Hypothèse : l'hôte réactivé avant la date peut annuler ce préavis, comme tout préavis de son côté.
- Ablation : sans les trois conditions « personne d'autre » et sans l'exonération, 3 rouges.
