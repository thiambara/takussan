---
id: TCK-4101
title: "Le gabarit pont_invitation reste en MARKETING, comme Meta l'a reclassé"
status: done
phase: P2
family: technique
estimate: XS
wave: null
created: 2026-12-31
updated: 2026-12-31
depends_on: []
blocks: []
spec_refs:
  features: []
  models:
    - docs/models-spec.md#55-notificationtemplate--extension-whatsapp-
tags: [whatsapp, pont, gabarits]
---

## Contexte

Meta a reclassé `pont_invitation` (fr, en) de UTILITY en MARKETING le 2026-11-19. L'action de déploiement
`ouvrir-le-pont-whatsapp` laissait le choix ouvert. Le porteur l'a tranché le 2026-12-31 : la catégorie reste MARKETING.

Décision : [ADR-0132](../../../adr/0132-le-pont-whatsapp-et-sms-relaie-le-fil-et-les-liens-d-action-font-un-geste.md),
amendement du 2026-12-31.

## Critères d'acceptation

- [x] AC1 — le registre (`notification_templates`) dit `meta_category = marketing` pour `pont_invitation` fr et en ; les trois autres gabarits du pont restent en `utility` (`GabaritsDuPontConformesAMetaTest`).
- [x] AC2 — `NotificationTemplate::META_CATEGORY_MARKETING` existe ; `models-spec` dit que seul ce gabarit est en `marketing`.
- [x] AC3 — l'action de déploiement note la décision ; il reste à relever l'approbation dans WhatsApp Manager.
