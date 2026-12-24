---
id: TCK-3450
title: "Intégrations : un fournisseur sorti du registre se dit « Fournisseur retiré », sans test ni identifiants neufs"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#31-integration-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md"
tags: [back, front, integrations, super-admin, agence, pistes]
---

## Objectif utilisateur

L'opérateur et l'agence voient qu'une intégration ne sert plus à rien, au lieu de la croire saine sur la foi d'un test que rien ne vérifie.

## Contexte

Réf : **P292.06** du fichier de pistes (angle 292). TCK-1170 a retiré `mail` et `sms` du registre et gardé leurs lignes, lisibles par le schéma générique : leur test réussissait encore, et leurs identifiants se remplaçaient.

### Décision du porteur

> une intégration dont la clé n'est plus au registre (`sms`, `mail`) rend l'état « Fournisseur retiré », jamais « Sain », et reste hors du compte des échecs ; le test et le remplacement des identifiants sont refusés par un 422 codé, à la console et à l'agence, et l'écran n'offre plus ces deux gestes ; changer `is_active` seul, lire, et supprimer côté agence restent possibles ; aucune ligne n'est modifiée ni effacée ; le cas de `IntegrationAdminTest` qui fige le succès du test d'une ligne `sms` devient le test du refus, voulu par cette décision ; tests : lignes `sms` et `mail` → jamais `healthy`, test et identifiants refusés des deux côtés, `is_active` seul admis ; témoin `sms_orange` inchangé ; reste : le sort de `mailgun`, encore au registre sans lecteur

## Reste à faire

- le sort de `mailgun`, encore au registre sans lecteur

## Delta à produire

- [x] `IntegrationProviderRegistry` : `has()`, l'état `provider_retired`, et le refus 422 `integration.provider_retired` commun aux deux surfaces.
- [x] Console (`IntegrationService`) : état rendu et filtrable, hors de `meta.failing` ; test et identifiants refusés ; `is_active` seul admis.
- [x] Agence (`IntegrationController`, `IntegrationResource`) : `health_status` rendu `provider_retired` ; mêmes refus.
- [x] Écrans : « Fournisseur retiré », sans « Tester », « Remplacer des identifiants… » ni « Configurer ».
- [x] Tests dans `IntegrationAdminTest`, `IntegrationTest`, et ceux des deux écrans.

## Critères d'acceptation

- [x] AC1 — Lignes `sms` et `mail`, saines ou en échec en base : `provider_retired` à la console et à l'agence, `meta.failing` à 0, ligne inchangée en base.
- [x] AC2 — Test et identifiants : 422 `integration.provider_retired` des deux côtés, rien d'écrit.
- [x] AC3 — `is_active` seul : 200 des deux côtés, même sans l'`api_key` du schéma générique ; suppression par l'agence : 204.
- [x] AC4 — Témoin `sms_orange` : `healthy`, test et remplacement acceptés.
- [x] AC5 — Les deux écrans disent l'état et n'offrent plus les deux gestes.

## Hors périmètre

- `mailgun` (ci-dessus) ; les fournisseurs du registre sans pilote.
- La suppression d'une ligne de plateforme, qu'aucune route n'offre.

## Notes d'implémentation

- À la console, `update` validait les identifiants enregistrés même pour `is_active` seul : une ligne `sms` sans `api_key` ne pouvait plus se couper. Le schéma n'est plus jugé pour un fournisseur retiré.
- L'état l'emporte sur « Désactivée » ; à l'agence, le bouton « Activer / Désactiver » dit encore si la ligne est active.
- « Configurer » disparaît en entier de la carte de l'agence : son dialogue est celui des identifiants. Les notes (`metadata`) ne s'y éditent donc plus pour ces lignes ; l'API ne les refuse pas.
- `filter[health_status]` de la liste de l'agence filtre toujours la colonne, pas l'état rendu ; aucun écran ne l'emploie.
- `IntegrationFactory` tire aussi `twilio` et `google`, hors du registre : un test qui teste la connexion ou pose des identifiants doit nommer son fournisseur (`test_test_endpoint_reports_ko_when_inactive` rougissait deux fois sur trois).
- Ablation : sept retraits à l'API (validation, état, deux refus à la console, deux à l'agence, ressource) et trois aux écrans, un rouge chaque fois.
