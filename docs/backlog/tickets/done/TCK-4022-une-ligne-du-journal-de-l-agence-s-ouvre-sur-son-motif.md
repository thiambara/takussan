---
id: TCK-4022
title: "Une ligne du journal de l'agence s'ouvre sur son motif et sa référence de paiement"
status: done
phase: P2
family: applicatif
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-4018, TCK-4020]
blocks: []
spec_refs:
  features:
    - "docs/features.md#26-audit--traçabilité"
  models:
    - "docs/models-spec.md#13-activitylog--remplacé-par-spatielaravel-activitylog"
  adr:
    - "docs/adr/0044-donnees-personnelles-chiffrement-journal-d-agence-registre-des-droits.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-348--ce-que-lécran-dit--journalisé--ou--enregistré--et-ce-que-le-journal-rend"
tags: [audit, agence, pistes]
---

# TCK-4022 — Une ligne du journal de l'agence s'ouvre sur son motif

## Objectif utilisateur

L'admin d'agence lit, dans son journal, le motif et la référence de paiement que d'autres écrans lui disent y trouver.

## Contexte

Réf : **P348.03** du fichier de pistes. La modération d'un avis, l'annulation et la remise à payer d'une commission renvoient au journal, qui n'affichait ni motif ni référence ; pour l'annulation, l'API ne rendait pas le motif non plus.

## Décision du porteur

> ADR-0044, amendement du 2026-12-26 sur le journal, point 3 : une ligne du journal de l'agence s'ouvre et montre le motif et la référence de paiement, et rien d'autre du contenu de l'événement ; l'API sert ces deux valeurs, prises dans `properties` ou dans `attribute_changes`, expurgées, et jamais le motif interne d'un geste de la plateforme ; livré avec P348.01 et P348.05, ou après elles, jamais avant ; une ligne sans motif ni référence ne s'ouvre pas ; tests, au téléphone et au bureau : avis supprimé → motif lu ; commission annulée → motif lu ; commission remise à payer → référence lue ; geste de la plateforme à motif interne → aucun motif, ni à l'écran ni dans la réponse ; ligne sans motif → pas de bouton ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `GET /api/audit-log` et ses alias : chaque ligne porte `reason`, `reason_code` et `payment_reference`, nuls si absents. `attribute_changes` n'est toujours pas servi.

## Contraintes strictes

- Le motif se lit après l'expurgation et la retenue du motif de la plateforme (TCK-4018, TCK-4020).
- Un code ne s'écrit jamais brut à l'écran.
- Rien d'autre du contenu de l'événement ne s'affiche.

## Delta à produire

- `LectureDeLAgence::motifEtReference()`, `AuditLogController::index()`.
- `MotifDAudit.tsx` dans la cellule « Action » du journal.
- Tests : `MotifEtReferenceAuJournalDAgenceTest`, `AuditTrail.motif.tck-4022.test.tsx`.

## Critères d'acceptation

- [x] Avis supprimé → motif lu.
- [x] Commission annulée → motif lu ; remise à payer → motif et référence lus.
- [x] Geste de la plateforme à motif interne → aucun motif, ni à l'écran ni dans la réponse.
- [x] Ligne sans motif ni référence → pas de bouton.
- [x] Au téléphone (390) comme au bureau (1280).

## Hors périmètre

- L'historique d'un objet et l'export gardent leur forme.

## Notes d'implémentation

- Une commission remise à payer garde aussi, dans la même ligne, le motif de l'annulation qu'elle efface : `reason` se lit en premier, et texte et code vont par paire, sinon le code de l'annulation s'accolait au motif de la remise.
- `reason` est un code pour quatre événements (`payment_ignored`, `payment_unignored`, `booking_expired`, `maintenance.cancelled_property_deleted`) ; un code sans libellé n'ouvre pas la ligne.
- Un geste de la plateforme dont le motif est choisi dans une liste (`property.withdrawn`) montre ce motif : c'est le point 2 de l'amendement.
