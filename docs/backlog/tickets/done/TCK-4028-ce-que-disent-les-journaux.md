---
id: TCK-4028
title: "Les journaux disent vrai : deux phrases, cinq libellés et le motif au panneau de la console"
status: done
phase: P2
family: applicatif
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-4022]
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
tags: [front, audit, console, pistes]
---

# TCK-4028 — Ce que disent les journaux

## Objectif utilisateur

L'admin d'agence lit le nom d'un geste, pas « Autre action ». L'opérateur lit le motif sans ouvrir le détail technique, et des phrases qui disent ce que fait le code.

## Contexte

Réf : **P348.06** du fichier de pistes. La précision d'un signalement n'est pas au journal ; une entrée du journal s'efface au terme de sa durée ; quatre événements que l'agence lit n'avaient pas de nom dans son journal.

## Décision du porteur

> quatre points : 1) le champ du signalement de conversation dit « Précision (gardée avec le signalement) » ; 2) le panneau du journal de la console dit « Une entrée du journal ne se modifie pas à la main ; elle s'efface au terme de sa durée de conservation. » ; 3) le journal de l'agence nomme `owner_departed`, `super_admin_agency_admin_named`, `super_admin_agency_reopened` et `super_admin_credits_adjusted` avec les libellés que la console a déjà, et le journal de la console nomme `radar_consent_reply_settled` « Réponse de consentement tranchée (Radar) » ; une garde de test compare les événements d'`AuditFamilies::EVENTS` aux libellés du journal de l'agence : un événement neuf sans libellé rougit, sauf s'il est dans une liste d'exceptions, où ceux qui n'en ont pas aujourd'hui entrent tels quels ; 4) le panneau du journal de la console montre une ligne « Motif » en clair quand l'événement en porte un, le « Détail technique » inchangé ; aucune ligne de plus n'est servie à l'agence, et ces points n'ajoutent à son écran ni motif ni adresse ; textes en `fr` et `en`, texte français en `wo` ; tests : les quatre événements lus par leur nom dans le journal de l'agence, la garde, et le panneau de la console avec et sans motif

## Contrat de données

- Aucun changement d'API. Le panneau lit le motif dans `properties`, que la console reçoit déjà.

## Contraintes strictes

- Aucune ligne de plus n'est servie à l'agence. Le « Détail technique » ne change pas.

## Delta à produire

- Libellés et phrases dans `fr.json`, `en.json`, `wo.json` (texte français).
- `motifDesProprietes()` et `useMotifDAudit()`, la ligne « Motif » de `JournalDAudit.tsx`.
- Garde `LibellesDuJournalDAgenceTest`.

## Critères d'acceptation

- [x] Les quatre événements se lisent par leur nom dans le journal de l'agence.
- [x] Un événement neuf sans libellé rougit, sauf exception écrite.
- [x] Le panneau de la console montre le motif quand l'événement en porte un, rien sinon.

## Hors périmètre

- Nommer les 105 événements de la liste d'exceptions.

## Notes d'implémentation

- La garde vit côté API : un événement naît dans `AuditFamilies`, et c'est la CI de l'API qui voit passer ce changement. Celle du front ne se déclenche pas sur ce fichier.
- Une cause technique (`property_deleted`) n'est pas un motif à lire : sans libellé, pas de ligne.
