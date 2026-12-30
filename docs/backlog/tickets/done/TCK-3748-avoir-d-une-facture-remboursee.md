---
id: TCK-3748
title: "L'avoir d'une facture payée puis entièrement remboursée se propose par un geste"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#9-invoice"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-320--facture-ou-acompte-de-réservation-payé-en-ligne-sans-avis-ni-reçu"
tags: [api, front, factures, avoir, pistes]
---

## Objectif utilisateur

L'administrateur émet l'avoir d'une facture dont l'argent a été rendu, quand il le décide.

## Contexte

Réf : **P320.04** du fichier de pistes. Une facture remboursée par le fournisseur restait `paid` sans avis ni mention, et aucun geste ne permettait l'avoir.

**Décision du porteur** : validé — d'abord : un remboursement constaté par le fournisseur prévient l'émetteur et les administrateurs actifs, et se lit sur la fiche de la facture (somme et date), statut inchangé ; ensuite, dans un second ticket : l'avoir, proposé par un geste et jamais automatique ; tests : facture réglée puis remboursée → un avis et une mention, toujours `paid` ; textes en `fr` et `en`, texte français en `wo`

Ce ticket porte la seconde partie, après TCK-3746.

## Contrat de données

- `POST /api/invoices/{id}/credit-note` ; 422 `invoice.cannot_credit`. Geste `abilities.credit`.

## Contraintes strictes (métier)

- Jamais automatique. Droit : celui d'annuler une facture émise (`invoices.write_off`), qui passe déjà par un avoir.
- L'avoir reprend tout le montant (ADR-0039 § 7) : il n'est offert qu'après un remboursement total, une seule fois.
- La facture reste `paid`.

## Delta à produire

- [x] Le geste, sa route et son prédicat jugé sous verrou.
- [x] « Émettre un avoir » sur la fiche.

## Critères d'acceptation

- [x] AC1 — Remboursée en entier : aucun avoir d'office ; le geste en crée un, numéroté, `void`, lu sur la facture.
- [x] AC2 — Un second geste, une facture non remboursée ou remboursée en partie : 422.
- [x] AC3 — Le client ne voit pas le geste (403).

## Hors périmètre

- L'avoir d'une facture remboursée en partie : un avoir partiel demande une règle de répartition de la TVA, que l'ADR-0039 ne donne pas.

## Notes d'implémentation

- Une hypothèse : la facture garde le statut `paid` après l'avoir, comme la décision le demande pour le remboursement.
