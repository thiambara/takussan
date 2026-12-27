---
id: TCK-3708
title: "Nommer qui a décidé d'une facture, d'un avis et d'un dossier KYC, et journaliser chaque décision"
status: done
phase: P2
family: front
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  models:
    - "docs/models-spec.md#77-serviceproviderbill-"
  adr:
    - "docs/adr/0039-les-sorties-d-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-314--décisions-du-personnel-que-rien-ne-permet-de-reprendre"
tags: [api, front, audit, pistes]
---

## Objectif utilisateur

Le personnel de l'agence lit qui a validé, rejeté, publié ou masqué ; la console lit qui a tranché un dossier KYC ; le journal garde chaque décision.

## Contexte

Réf : **P314.09** du fichier de pistes. L'API rendait des identifiants (`validated_by_id`, `reviewed_by`) qu'aucun écran ne lit ; valider ou rejeter une facture, et publier un avis seul, n'écrivaient rien au journal.

**Décision du porteur** : validé — le nom de qui a décidé est rendu au seul personnel pour une facture de prestataire et un avis, et à la seule console pour un dossier KYC, comme P293.06 ; la décision sur une facture et toute décision unitaire sur un avis écrivent leur ligne de journal ; tests : personnel → nom ; prestataire, auteur de l'avis et bailleur → aucun nom

## Contrat de données

- `decided_by: {id, name}|null` sur une facture d'intervention et sur un avis, clé absente pour qui n'a pas à la lire.
- `reviewer: {id, name}|null` sur un dossier KYC, à la console seule.
- Journal : `service_provider_bill.validated`, `service_provider_bill.rejected`, `review.published`.

## Contraintes strictes (métier)

- Même règle que P293.06 : le personnel de l'agence, jamais la personne concernée, même du personnel.
- Aucun nom sur une route publique, au prestataire, à l'auteur de l'avis ni au bailleur.

## Delta à produire

- [x] `App\\Services\\Lecture\\Decideur`, la règle écrite une fois.
- [x] Le masquage sans motif garde aussi son auteur dans `metadata`.
- [x] « Validée par », « Rejetée par », « Publié par », « Masqué par », « Décidé par » sur les trois écrans.

## Critères d'acceptation

- [x] AC1 — Personnel → nom, sur la fiche et dans la liste.
- [x] AC2 — Prestataire, auteur de l'avis, bailleur → aucun nom.
- [x] AC3 — Console → nom de l'opérateur ; agence → aucun nom.
- [x] AC4 — Chaque décision unitaire laisse sa ligne au journal, avec son auteur.

## Hors périmètre

- L'action de rejouer un rejet KYC depuis la console.
- Les identifiants bruts (`validated_by_id`, `reviewed_by`), laissés tels quels.

## Notes d'implémentation

- Piège : juger « personnel » à chaque ligne relit le profil actif en base ; `ReviewFlagsQueryCountTest` l'a attrapé (68 → 225 requêtes). L'agence du lecteur se passe donc en argument, et les décideurs d'une page se chargent en une requête (`Review::chargerLesDecideurs`).
- Une décision prise par la plateforme sur un avis nomme aussi son auteur au personnel : la décision du porteur ne distingue pas.
- Événement `review.published` plutôt que `review.moderated` : le libellé de ce dernier dit « (lot) ».
