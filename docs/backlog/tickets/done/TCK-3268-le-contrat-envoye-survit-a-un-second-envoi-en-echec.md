---
id: TCK-3268
title: "Le contrat déjà envoyé survit à un second envoi en signature qui échoue"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#82-leasesignature-"
  adr:
    - "docs/adr/0042-preuve-de-consentement-a-la-signature-du-bail.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-272--ligne-sans-fichier-fichier-perdu--ce-qui-reste-quand-le-disque-des-médias-échoue"
tags: [baux, signature, medias, back, pistes]
---

## Objectif utilisateur

Le locataire et le bailleur lisent et signent toujours le contrat envoyé, même si un second envoi échoue.

## Contexte

Réf : **P272.06** du fichier de pistes. Le second envoi rangeait le nouveau PDF avant d'écrire le bail et de clore les candidatures ; une erreur ensuite rendait la ligne de l'ancien contrat, pas son fichier. La voie papier et le renouvellement rangent déjà le fichier en dernier (« M-F »).

## Contrat de données

- `POST /api/leases/{lease}/signature-request` : réponses inchangées.

## Contraintes strictes (métier)

- Le contrat figé se conserve (ADR-0042 § 1) : un envoi qui échoue ne touche pas au précédent.

## Delta à produire

- [x] `LeaseSignatureService::request()` : le fichier après l'écriture du bail et la clôture des candidatures.

## Critères d'acceptation

- [x] AC1 — Erreur à la clôture au second envoi : l'ancien contrat se télécharge et le code de signature part ; l'envoi suivant réussit, avec un seul contrat.

## Hors périmètre

- La cause réelle d'une telle erreur (un interblocage reste supposé, jamais observé).

## Notes d'implémentation

- Ablation : ordre d'origine → rouge, fichier de l'ancien contrat absent.
