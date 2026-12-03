---
id: TCK-3045
title: "API des abonnements : la liste des abonnements des agences, agences et revenu par plan, impact d'une modification, plans sous second facteur, code de plan figé"
status: todo
phase: P1
family: back
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-03
depends_on: []
blocks: [TCK-3046]
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#43-plan-"
    - "docs/models-spec.md#44-agencysubscription-"
tags: [back, console, super-admin, argent, abonnements, plans, securite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Les deux leviers de revenu de la plateforme (prix d'un plan, commission sur les flux) ne changent plus d'un clic : le serveur exige le second facteur, rend **combien d'agences** une modification touche, et la console peut montrer **qui paie quoi**. Chantier C de l'[audit 10](../../../qa/audit-ux-2026-11/10-console-argent.md#3-abonnements--super-adminplans), décisions **2a** et **8a** retenues.

## Contrat de données

**Re-mesurer avant d'implémenter** (relevé du 2026-12-03, par lecture). `PlanController` (`admin.php` « plans », `super_admin` seul) : `index`, `store`, `update` (fusion clé par clé de `limits`, TCK-2114), `destroy` (409 `plan.in_use` si des abonnements existent). **Aucun** de ces gestes n'est dans `ProtectedActions`, alors que tous les autres gestes d'argent de la famille y sont. `UpdatePlanRequest` accepte `code` (clé lue par l'API et les rapports). Les abonnements d'une agence se lisent un à un (`GET /api/admin/agencies/{agency}/subscription`, `AgencySubscriptionController`) ; **aucune** liste transverse. Statuts : `trialing`, `active`, `past_due`, `suspended`, `ended` ; scope `active()` = non terminé et `trialing|active`. La commission est figée au paiement (`platform_fee_pct_at_payment`) ; `platform_fee_pct_override` d'un abonnement l'emporte sur celle du plan.

**À ajouter (prescriptif) :**

1. **Second facteur** : `PlanController@store`, `@update`, `@destroy` dans `ProtectedActions` (bloc « TCK-633 lot F » ou un bloc daté de ce ticket). Un jeton sans preuve récente reçoit le refus de second facteur habituel.
2. **Code figé** : `UpdatePlanRequest` refuse `code` (`prohibited`, 422 `validation`) ; `store` le garde obligatoire.
3. **`PlanResource`** gagne `agencies_count` (abonnements non terminés du plan), `trialing_count`, `past_due_count`, `fee_override_count` (abonnements non terminés avec `platform_fee_pct_override` non nul — une commission changée ne les touche pas), `monthly_revenue` (chaîne décimale : somme du prix du plan sur les abonnements `active`, la même règle que le MRR de `PlatformReportingService::revenue`, **une seule fonction**). Calculés par sous-requêtes agrégées (pas de N+1).
4. **Liste** : `GET /api/admin/subscriptions` (`AgencySubscriptionIndexController` ou méthode `index` d'`AgencySubscriptionController`), `super_admin` seul ; abonnements non terminés ; par ligne `{id, agency: {id, name}, plan: {id, code, label}, status, started_at, trial_ends_at, current_period_end, monthly_amount, currency: "XOF", fee_pct_effective}` ; `filter[status]`, `filter[plan_id]`, `filter[search]` (nom d'agence, `CaseInsensitive`), `sort` en liste blanche (`agency`, `-current_period_end`, `status`), 25 par page ; `meta.counts: {active, trialing, past_due, suspended}`. Les filtres et le tri passent par liste blanche avant tout accès au modèle.
5. Tests : la classe du module (ADR-0140).

## Contraintes strictes (métier)

- **Non-fuite** : `viewer` et `support` → 403 sur `subscriptions` et les routes de plans (`PlatformRoutesDefaultDenyTest`).
- Le **second facteur** est éprouvé par ablation : retirer l'entrée de `ProtectedActions` → le test qui attend le refus rougit.
- `monthly_revenue` d'un plan et le MRR du rapport sur le même instant ont **la même valeur** (test croisé).
- **Pas de régression** : fusion de `limits` (TCK-2114), 409 `plan.in_use`, champs `trial_days`/`is_active`/`sort_order` (TCK-977), activité `Billing` (`super_admin_plan_*`), saisie des montants en texte côté front (ADR-0135).

## Delta à produire

- [x] `ProtectedActions` ; `UpdatePlanRequest` ; `PlanResource` et ses agrégats ; route, contrôleur et ressource de la liste.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — `PATCH /api/admin/plans/{pro}` sans preuve récente de second facteur → refus de second facteur, plan inchangé en base ; avec preuve → 200. Même chose pour `POST` et `DELETE`.
- [x] AC2 — `PATCH … {code: "x"}` → 422, `code` inchangé.
- [x] AC3 — Jeu connu (Pro : 2 actifs dont 1 avec commission négociée, 1 essai ; Gratuit : 2 actifs) : `agencies_count` 3, `trialing_count` 1, `fee_override_count` 1, `monthly_revenue` « 100000.00 » pour Pro ; égal au MRR du rapport à l'instant.
- [x] AC4 — `GET /api/admin/subscriptions?filter[status]=past_due` ne rend que les impayés, agence nommée ; `sort=unguard` → 422 ou ignoré (jamais appelé, mémoire « nom venu de l'URL jamais appelé »).
- [x] AC5 — `viewer`, `support` : 403 sur les cinq routes.

## Hors périmètre

- L'écran (TCK-3046).
- Une date d'effet différée pour un changement de prix ou de commission (aucune n'existe ; la phrase d'impact dit ce que le code fait).
- La facturation et l'encaissement des abonnements.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **Second facteur** : `PlanController@store|update|destroy` dans `ProtectedActions::STEP_UP` (bloc daté TCK-3045). Ablation faite : les trois lignes retirées → `test_les_gestes_sur_un_plan_exigent_une_preuve_recente_du_second_facteur` rouge (200 au lieu de 403), restaurées (md5 identique).
- **Code figé** : `UpdatePlanRequest` → `code: prohibited` (ablation : rouge). `store` le garde obligatoire.
- **Impact** : `PlanResource` gagne `agencies_count`, `trialing_count`, `past_due_count`, `fee_override_count` (`withCount`, sous-requêtes) et `monthly_revenue` (chaîne `numeric(14,2)`), posés par `PlanController` seul — absents d'un plan inclus dans un abonnement (testé).
- **Une seule fonction** : la règle du MRR est extraite dans `PlatformReportingService::revenueQuery()` ; `subscriptionRevenueAt()` (total) et `mrrByPlanAt()` (groupé par plan, une requête) la lisent. **Écart assumé** : le code fait foi sur le ticket — le MRR compte `active` **et** `past_due` hors essai au point et période commencée (ADR-0057 §2), pas les seuls `active`. Test croisé discriminant (impayé, essai au point, période future) ; ablation par une somme naïve des `active` → rouge.
- **Liste** : `GET /api/admin/subscriptions` (`AgencySubscriptionController@index`, `IndexAgencySubscriptionRequest`, `AgencySubscriptionRowResource`), 25/page, filtres et tri en liste blanche (422 sur `sort=unguard`, `filter[unguard]`, `filter[status]=ended`), recherche `CaseInsensitive` échappée, tri `status` par urgence, agence supprimée lisible. `started_at` = `created_at` (aucune colonne de début). `meta.counts` ignore `filter[status]` (onglets), garde `plan_id`/`search`.
- **Front a minima** (`AdminPlansClient`) : le code d'une ligne est en lecture seule et ne part plus au `PATCH` ; les trois mutations passent par `avecGardeDoubleFacteur`. Test vitest ajouté.
- Tests : `BillingPlansTest` (24 verts), `PlatformRevenueMrrTest`, `PlatformReportingTest`, `PlatformMetricsSnapshotTest`, `PlatformRoutesDefaultDenyTest`, `ProtectedActionsCoverageTest`, `AdminConsoleValidationTest`… (121 verts). Pint, ESLint propres ; tsc : 2 erreurs hors ticket (`platform.agencies.suspend`, autre agent).
- Non traité (hors prescription) : `AgencySubscriptionController@store|cancel|updateOverrides` déplacent aussi la commission et ne sont pas sous step-up.
