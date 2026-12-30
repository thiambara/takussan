---
id: TCK-4024
title: "Tâche, état des lieux, liste d'entrée et document entrent au journal de l'agence"
status: done
phase: P2
family: applicatif
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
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
tags: [back, front, audit, pistes]
---

# TCK-4024 — Quatre sujets entrent au journal de l'agence

## Objectif utilisateur

L'admin d'agence retrouve dans son journal les gestes sur une tâche, un document, un état des lieux ou la liste d'entrée d'un locataire, dont le retour en brouillon qui efface une signature.

## Contexte

Réf : **P348.04** du fichier de pistes. L'agence d'une ligne vient de son sujet ; ces quatre modèles n'en rendaient aucune, et leurs lignes ne se lisaient qu'à la console.

## Décision du porteur

> ADR-0044, amendement du 2026-12-26 sur le journal, point 4 : `Task`, `Inventory`, `TenantOnboardingChecklist` et `Document` implémentent `HasAuditAgency` et rendent l'agence de leur parent, parent supprimé compris ; une pièce de profil (carte d'identité, RIB) ne rend aucune agence, et ses lignes restent à la seule console ; une migration donne leur agence aux lignes déjà écrites sur ces quatre sujets qui n'en ont pas, avec la même exception, sans toucher à une ligne qui en a une ni à une ligne dont l'agence ne se retrouve pas ; une garde de test : tout modèle sujet d'une activité rend une agence ou figure dans une liste d'exceptions motivée ; tests, par HTTP en administrateur d'agence : tâche créée puis supprimée, version de document, état des lieux remis en brouillon, liste d'entrée → lignes lues ; pièce de profil → absente ; autre agence → absente ; migration → lignes passées rattachées, pièce de profil laissée sans agence

## Contrat de données

- `activity_log.agency_id` : posé à l'écriture pour ces quatre sujets ; rattrapé par migration pour les lignes passées. Aucune colonne neuve.

## Contraintes strictes

- Une pièce de profil (`Document::isProfilePiece()`) ne rend aucune agence au journal.
- La migration ne touche ni une ligne rattachée, ni une ligne dont l'agence ne se retrouve pas.

## Delta à produire

- `auditAgencyId()` sur `Task`, `Inventory`, `TenantOnboardingChecklist`, `Document`.
- Migration `2026_12_26_402400_backfill_agency_id_of_child_subjects_on_activity_log`.
- Libellés d'objet « État des lieux » et « Liste d'entrée du locataire ».
- Garde `SujetsDuJournalTest`.

## Critères d'acceptation

- [x] Tâche créée puis supprimée, version de document, état des lieux remis en brouillon, liste d'entrée → lignes lues, parent supprimé compris.
- [x] Pièce de profil → absente ; autre agence → absente.
- [x] Migration : lignes passées rattachées, pièce de profil laissée sans agence.
- [x] Un sujet neuf sans agence ni exception motivée rougit.

## Hors périmètre

- Les autres sujets sans agence, listés avec leur motif dans la garde.

## Notes d'implémentation

- `AgenceDeLObjet::pour()` lisait `HasAuditAgency` avant le porteur. Laissé tel quel, il aurait rendu nulle l'agence d'une pièce de profil, donc ouvert son écriture sous une agence suspendue (ADR-0048). Le porteur passe désormais d'abord ; un test le garde.
- `leases.agency_id` peut être nul : l'état des lieux se rabat sur l'agence du bien.
- Le `down()` de la migration ne fait rien : l'ancien code ne lit pas ces rattachements, et les vider perdrait un fait juste.
- La garde relève les sujets dans le texte des écrivains (`performedOn($x)`) ; une variable au type illisible fait entrer tous les modèles importés par son fichier.
