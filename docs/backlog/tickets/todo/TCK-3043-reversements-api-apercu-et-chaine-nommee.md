---
id: TCK-3043
title: "API des reversements : aperçu « à blanc » de la clôture, agence et auteurs nommés, paiements du reversement listés, comptes par étape et « ce qui attend mon geste »"
status: todo
phase: P1
family: back
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-03
depends_on: []
blocks: [TCK-3044]
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#45-platformpayout-"
tags: [back, console, super-admin, argent, reversements, quatre-yeux, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Avant de clôturer, le super-admin voit **ce qui sera clôturé** (agences, paiements, net, agences écartées et pourquoi) ; avant d'approuver ou de payer, il voit **à qui** part l'argent, **qui** a clôturé ou approuvé, et **quels paiements** composent le reversement. Le front (TCK-3044) ne recalcule rien : il lit ce contrat. Chantier B de l'[audit 10](../../../qa/audit-ux-2026-11/10-console-argent.md#2-reversements--super-adminpayouts), décision **4a** retenue ; [ADR-0039](../../../adr/0039-les-sorties-d-argent.md) § 4 (quatre yeux).

## Contrat de données

**Re-mesurer avant d'implémenter** (relevé du 2026-12-03, par lecture). Routes `admin.php` « payouts » (`PlatformPayoutController`, `super_admin` seul) ; `closePeriod`, `approve`, `markPaid`, `cancel` dans `ProtectedActions` (second facteur récent). `PlatformPayoutResource` rend `agency_id`, `closed_by_id`, `approved_by`, `paid_by_id` (des **identifiants**), `approved_at`, `processed_at`, `payment_reference`, `breakdown` (comptes et sommes par réservations / baux, sur `show` seulement) ; `closePeriod` rend `excluded: [{agency_id, reason}]` (`agency_not_active`, `already_closed`, devises mélangées). Statuts : `pending`, `approved`, `processing`, `paid`, `failed`, `cancelled` (les deux du milieu ne sont plus proposés au filtre, TCK-2078). Montants en `float` dans la ressource (principe 3 : la chaîne décimale est la forme cible ; ne pas changer le type des champs existants dans ce ticket — les champs neufs sont en chaîne).

**À ajouter (prescriptif, additif — aucun champ existant ne change de sens) :**

1. **Noms** dans `PlatformPayoutResource` : `agency: {id, name}`, `closed_by: {id, name} | null`, `approver: {id, name} | null`, `paid_by: {id, name} | null` — chargés par `with()` dans `index` (pas de N+1, test qui compte les requêtes). `excluded[]` gagne `agency: {id, name}`.
2. **Paiements du reversement** sur `show` : `payments: [{type: booking_payment|lease_payment, id, reference_number, property: {id, title} | null, paid_at, net, fee, currency}]` (chaînes décimales), triés par date, **bornés à 200** avec `payments_count` ; au-delà, le front dit « 200 premiers sur N ».
3. **Comptes par étape** : `GET /api/admin/payouts/summary` (littéral **avant** `{payout}`) → `{stages: {to_approve: {count, net_total}, to_pay: {…}, paid: {…}, cancelled: {…}}, actionable_by_me: {to_approve, to_pay}}` — `to_approve` = `pending` ; `to_pay` = `approved` ; `actionable_by_me` exclut ce que l'opérateur a clôturé (pour approuver) ou approuvé (pour payer), règle **identique** à celle des gestes (une seule fonction, appelée par les deux). Totaux par devise si plusieurs.
4. **Aperçu de clôture** : `POST /api/admin/payouts/close-period/preview`, même `ClosePlatformPayoutPeriodRequest`, **n'écrit rien** → `{would_create: [{agency, period_start, period_end, payments_count, gross, fee, net, currency}], excluded: [{agency, reason}], totals: [{currency, payments_count, gross, fee, net}], fingerprint}`. **Un seul calcul** : `PlatformPayoutService` sépare « planifier » (pur) et « écrire » ; `closePeriod` écrit le plan qu'il recalcule. `closePeriod` accepte `expected_fingerprint` facultatif : s'il diffère du plan recalculé → **409 `payouts.preview_stale`**, rien n'est écrit.
5. L'aperçu n'est **pas** dans `ProtectedActions` (lecture) ; il reste au `super_admin` seul (aucun geste déclaré, `PlatformRoutesDefaultDenyTest`).

## Contraintes strictes (métier)

- **Quatre yeux** (ADR-0039 § 4) : inchangés côté serveur ; `actionable_by_me` ne les **décide** pas, il les reflète — un test croise, sur un jeu connu, `actionable_by_me` et le refus de `approve` / `markPaid` par la même personne.
- **L'aperçu n'écrit rien** : ni reversement, ni rattachement de paiement (`platform_payout_id`), ni activité, ni cache.
- **Non-fuite** : `viewer` et `support` reçoivent 403 sur `summary` et `preview`.
- **Pas de régression** : `excluded` garde `agency_id` et `reason` ; `breakdown` inchangé ; pagination 30 et tri par fin de période décroissante (TCK-1751) ; `refunded_since_paid` (TCK-2320).

## Delta à produire

- [x] Ressource et `index` : noms, `with()`.
- [x] `show` : `payments` bornés.
- [x] `summary` et la règle « actionable » partagée avec les gestes.
- [x] Planification pure + `preview` + `expected_fingerprint` sur `closePeriod`.
- [x] Tests (`PlatformPayoutTest` ou la classe du module, ADR-0140 : une classe par module).

## Critères d'acceptation

- [x] AC1 — `preview` puis `closePeriod` sur les mêmes données : `would_create` et les reversements créés ont les mêmes agences, comptes, brut, commission et net. Après `preview` seul : `platform_payouts` et `platform_payout_id` des paiements inchangés (assertion en base). Ablation : faire écrire la planification → rouge.
- [x] AC2 — Un paiement éligible ajouté entre `preview` et `closePeriod` avec `expected_fingerprint` → 409 `payouts.preview_stale`, zéro reversement créé ; sans `expected_fingerprint`, comportement d'aujourd'hui.
- [x] AC3 — Mariama clôture, Ibrahima approuve : pour Mariama `actionable_by_me.to_approve` = 0 et `to_pay` = 1 ; pour Ibrahima `to_approve` = 0 et `to_pay` = 0 ; `approve` par Mariama → refus (non-régression).
- [x] AC4 — `index` rend `agency.name` et `closed_by.name` ; le nombre de requêtes ne croît pas avec le nombre de lignes (30 lignes = 3 lignes ± constante).
- [x] AC5 — `show` d'un reversement de 4 paiements rend 4 `payments` avec `reference_number` et `property.title` ; `breakdown` inchangé.
- [x] AC6 — `support` et `viewer` : 403 sur `summary`, `preview`, `index`.

## Hors périmètre

- L'écran (TCK-3044).
- Changer le type des montants existants de `float` en chaîne (concerne aussi la console d'agence, `PayoutTable` partagé).
- Le décaissement automatique (ADR-0039 : manuel et tracé).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- `PlatformPayoutService` : `planForAgency()` (pur, verrou en option) que `closeForAgency()` écrit et `planClose()` lit ; empreinte sha256 (ids triés, montants, écartées) ; `closePeriod(…, $expectedFingerprint)` refuse **avant** la première transaction. `mayHold()` : la règle des quatre yeux côté acteur (geste précédent + bénéficiaire), appelée par `approve`/`markPaid` (en levant) et `summary()` (en comptant). `payments()` : lignes bornées, pénalité payée seule comprise (`late_fee_only: true`).
- Routes `POST payouts/close-period/preview`, `GET payouts/summary` (littérales avant `{payout}`, super_admin seul, hors ProtectedActions). Noms par `whenLoaded` : chargés par la seule console — `/api/me/payouts`, qui emploie la même ressource, ne lit ni noms d'opérateurs ni lignes (test).
- Tests : 7 dans `PlatformPayoutTest` (AC1-6 + non-fuite vers l'agence) ; ablations rouges : aperçu qui écrit, empreinte non vérifiée, règle du clôtureur, règle du bénéficiaire, `with()` retiré, chargement par ligne, nom servi à l'agence.
- **Écarts assumés** : code d'erreur **`platform_payout.preview_stale`** (groupe existant de la chaîne), pas `payouts.preview_stale`. `net_total` est une **liste** `[{currency, net}]` (vide si l'étape est vide), pas un scalaire. Les lignes portent aussi `gross` et `late_fee_only` ; le net d'une ligne = (payé − rendu + pénalité encaissée avec) − commission arrondie ligne à ligne : leur somme retombe sur le net figé. Pagination par défaut : 20 dans le code (pas 30), inchangée. `excluded[]` garde `agency_id` et `reason`, gagne `agency` — trois assertions `assertSame` d'anciens tests projetées sur `{agency_id, reason}`.
- Hors de ce ticket : `DateInventoryByValueTest` rougit sur `AgencySubscriptionRowResource` et `PlanResource::0` (TCK-3045) ; mes deux clés y sont inscrites.

