---
id: TCK-3170
title: "Sous impersonation, le retéléchargement d'un export gardé (GET /api/me/exports/{id}/download) est refusé"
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
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#83-impersonationsession-"
    - "docs/models-spec.md#128-exportfile-"
  adr:
    - "docs/adr/0055-impersonation-en-lecture-seule-sans-jeton-dans-la-page.md"
    - "docs/adr/0115-les-fichiers-d-export-se-gardent-sept-jours.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-264--routes-get-qui-écrivent"
tags: [api, impersonation, export, rgpd, pistes]
---

## Objectif utilisateur

Un opérateur qui impersonne un membre d'agence ne repart pas avec un fichier d'export de sa cible.

## Contexte

Réf : **P264.02** du fichier de pistes, `retenu · autonome` (critère A1). ADR-0055 § 3 refuse les téléchargements
d'export sous impersonation ; la route de retéléchargement, arrivée ensuite avec TCK-2866, n'est pas entrée dans
`EnforceImpersonationReadOnly::REFUSED_READS`.

## Contrat de données

- Aucun changement de schéma ni de forme de réponse.
- `GET /api/me/exports/{id}/download` sous impersonation : 403 `impersonation.read_only`.

## Contraintes strictes (métier)

- La liste `GET /api/me/exports` reste lisible sous impersonation : elle ne rend aucun contenu de fichier.
- L'auteur, sous son propre jeton, retélécharge comme avant.

## Delta à produire

- [x] `api/me/exports/*` dans `REFUSED_READS`.
- [x] Test dans `tests/Feature/Admin/Platform/ImpersonationReadOnlyTest.php`.

## Critères d'acceptation

- [x] AC1 — Sous le jeton d'impersonation d'un admin d'agence qui a exporté ses clients, le retéléchargement rend
      403 `impersonation.read_only`, et aucun `data_export_redownloaded` n'est journalisé.
- [x] AC2 — Sous le même jeton, `GET /api/me/exports` rend 200 avec la ligne de l'export.
- [x] AC3 — L'auteur, sous son propre jeton, reçoit le fichier (200).

## Hors périmètre

- Le texte de l'écran « Mes derniers exports » quand le téléchargement est refusé.
- Les autres pistes de l'angle 264, qui attendent le porteur.

## Notes d'implémentation

- Ablation : sans la ligne de `REFUSED_READS`, le test rougit sur « Expected response status code [403] but received
  200 » ; les neuf autres cas de la classe restent verts.
- `impacted-tests --connus` relie ce middleware, traversé par toute requête de l'API, à 1 586 classes : sélection non
  lancée en local, laissée à la CI de la PR.
