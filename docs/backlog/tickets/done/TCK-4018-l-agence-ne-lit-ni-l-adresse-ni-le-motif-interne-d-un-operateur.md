---
id: TCK-4018
title: "L'agence ne lit ni l'adresse d'un opérateur ni son motif interne"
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
tags: [back, front, audit, rgpd, pistes]
---

## Objectif utilisateur

L'opérateur de la plateforme sait que son motif interne reste interne, et l'agence voit ce qui a été fait chez elle, et par qui.

## Contexte

Réf : **P348.05** du fichier de pistes. Un motif annoncé « gardé au journal » se lisait dans le journal, l'historique d'un objet et l'export de l'agence visée, avec l'adresse de l'opérateur.

## Décision du porteur

> ADR-0044, amendement du 2026-12-26 sur le journal, point 2 : d'un geste de la plateforme, l'agence lit la ligne, le nom de l'opérateur et le motif choisi dans une liste ; elle ne lit ni son adresse e-mail, ni le texte libre du motif, dans la liste, dans l'historique d'un objet comme dans l'export ; l'inverse se déclare : seul un motif que l'écran annonce « transmis aux admins de l'agence » lui est servi, et un geste neuf est retenu par défaut ; un opérateur sans nom se dit « Takussan » ; la règle vaut à la lecture, donc aussi pour les lignes passées, sans en réécrire ; la console lit tout, comme avant ; l'adresse d'un membre de l'agence reste servie ; tests : crédits ajustés, archivage en lot, nomination et réouverture → ligne et nom lus, ni adresse ni motif dans les trois lectures ; motif annoncé transmis → lu ; console → tout ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `GET /api/audit-log`, `GET /api/audit-log/{entity}/{id}` et leurs alias : chaque ligne porte `by_platform` ; `causer.email` est nul pour un opérateur qui n'est pas membre de l'agence ; `properties` sans texte libre de motif.
- Export d'agence, synchrone et en file : même règle sur `properties_diff` ; un opérateur sans nom y est « Takussan ».

## Contraintes strictes

- La règle s'applique à la lecture ; aucune ligne n'est réécrite.
- Un geste neuf est retenu par défaut. Seul `LectureDeLAgence::MOTIFS_TRANSMIS` ouvre un motif.
- La console lit tout.

## Delta à produire

- `App\Services\Audit\LectureDeLAgence`, lue par `AuditLogController` et `ActivityLogExporter`.
- « Takussan » dans le journal de l'agence et dans l'historique d'un bail.
- Tests : `GesteDeLaPlateformeLuParLAgenceTest`, `AuditTrail.plateforme.tck-4018.test.tsx`.

## Critères d'acceptation

- [x] Crédits ajustés, archivage en lot, nomination, réouverture → ligne et nom lus, ni adresse ni motif dans les trois lectures.
- [x] Motif annoncé transmis → lu dans les trois.
- [x] Geste inconnu d'un opérateur, même révoqué et supprimé → retenu.
- [x] Motif et adresse d'un membre de l'agence → servis.
- [x] Console et son export → tout.

## Hors périmètre

- Le motif affiché à l'écran de l'agence (P348.03).

## Notes d'implémentation

- Une ligne du journal ne dit pas de quelle surface elle vient. Un opérateur qui est aussi membre de l'agence voit donc retenu le motif de ses gestes faits dans `/app` ; son adresse, elle, reste servie. Le lever demanderait une marque à l'écriture.
- Le rejet et la réouverture d'un KYC s'ajoutent aux motifs transmis : leur écran dit « L'agence recevra ce motif ».
