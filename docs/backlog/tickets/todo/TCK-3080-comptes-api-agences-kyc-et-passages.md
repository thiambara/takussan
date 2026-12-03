---
id: TCK-3080
title: "API des comptes (1/2) : la vérification n'a qu'une porte, le KYC — agences lisibles d'un coup d'œil (KYC, plan, passage, revenu), fiche d'agence (à décider, historique, argent), file KYC à échéance, passages nommés et décidables, relances, clôture d'abonnement motivée"
status: todo
phase: P1
family: back
estimate: L
wave: 102
created: 2026-12-03
updated: 2026-12-03
depends_on: []
blocks: [TCK-3083, TCK-3084, TCK-3085, TCK-3086]
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#2-agency"
    - "docs/models-spec.md#42-kycdossier-"
    - "docs/models-spec.md#44-agencysubscription-"
    - "docs/models-spec.md#49-agencyupgraderequest-"
tags: [back, console, super-admin, comptes, agences, kyc, passages, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Une agence qui attend Takussan (KYC déposé, passage demandé, essai qui finit) se voit **dans la liste**, sans ouvrir quatre fiches ; une décision impossible (passage sans KYC vérifié) se sait **avant** d'ouvrir la demande, et se débloque d'un geste (« Relancer pour le KYC ») ; la vérification d'une agence n'a **qu'une** porte, la décision KYC ([audit 09](../../../qa/audit-ux-2026-11/09-console-comptes-et-agences.md), chantiers A, B, E, F ; « Retenu (délégué, 2026-12-03) » : **1a**, **2a**, **3b**). Ce ticket porte les contrats ; les pages sont TCK-3083 (liste), TCK-3084 (fiche), TCK-3085 (KYC), TCK-3086 (passages).

## Contrat de données

**Re-mesurer chaque affirmation avant d'implémenter** (relevé du 2026-12-03, par lecture).

### 1. Une seule porte de vérification (décision 1a)

Relevé : `AgencyModerationController::verify` (`:191`) refuse 422 `agency.kyc_not_verified` tant que le dossier n'est pas vérifié ; or `KycWorkflowService::verify` (`:212-237`) pose **déjà** `is_verified = true`, `verified_at` **et `status = active`** ; `KycExpiryService::expire` retire `is_verified` à l'échéance (`:122`). `unverify` passe l'agence `inactive`. Un dossier `verified` ne peut pas être rejeté (`assertTransitionable` : `submitted` seul).

- **Les routes `POST admin/agencies/{agency}/verify` et `…/unverify` sont retirées** (route, méthode, tests ; `ProtectedActions` et recensements à jour). **Tranché à la rédaction** : une route qui reste est une seconde porte, même sans bouton. Les activités passées `super_admin_agency_verified` / `…_unverified` restent lisibles au journal (le front garde leurs libellés).
- **Le KYC vérifié ne lève plus une suspension** : `KycWorkflowService::verify` pose `is_verified` et `verified_at` mais **ne touche pas `status` d'une agence `suspended`** (ADR-0048 : `reinstate` est la seule sortie de `suspended`) ; une agence `inactive` passe `active` comme aujourd'hui (`AgencyStatus` : `active`, `inactive`, `suspended`). **Tranché à la rédaction** (la plus prudente : sans cette garde, la porte unique lèverait une suspension sans motif).
- Le retrait de la vérification hors échéance passe par **Suspendre** (motif, ADR-0048). Aucun geste « retirer la vérification » neuf.

### 2. Liste des agences — `GET admin/agencies` (`AgencyModerationController::index`)

**Tranché à la rédaction — ce que chaque niveau lit du KYC** (la plus prudente, ADR-0047 § 1 : le `super_admin` seul lit le KYC) : au niveau qui porte `platform.kyc.view`, `kyc` est complet (§ ci-dessous) ; **en dessous**, `kyc` se réduit à `{state: verified|expiring|not_verified, expires_at|null}` — ce que dit déjà `is_verified`, plus l'échéance d'une vérification acquise — **sans** `dossier_id`, `submitted_at`, ni distinction soumis / à compléter / rejeté. `filter[kyc]=to_review` et `missing` y rendent 422 ; `meta.counts.kyc_to_review` y est absent.

Chaque ligne gagne, **par sous-requêtes agrégées, sans N+1** :

| Clé | Contenu | Geste requis pour la clé |
|---|---|---|
| `kyc` | `{dossier_id\|null, state: missing\|pending\|submitted\|verified\|rejected\|expiring, submitted_at, expires_at}` (`dossier_id` mène à `/kyc?dossier=<id>` ; `expiring` = vérifié et `expires_at` ≤ 30 j) | complet : `platform.kyc.view` ; réduit en dessous (tranché ci-dessus) |
| `plan` | `{code, label, status: trialing\|active\|past_due\|suspended, trial_ends_at}` ou `null` (aucun abonnement ouvert) | `platform.agencies.view` (l'abonnement d'une agence se lit déjà à ce niveau : `subscription.show`) |
| `pending_upgrade` | `{id, submitted_at}` ou `null` | **`super_admin`** : clé **absente** sinon (la page des passages lui est réservée) |
| `revenue_30d` | chaîne décimale, même règle que la tuile « Revenu 30 j » d'`AgencyDetailController::health` (**une seule fonction**) | `platform.agencies.view` |
| `city` | ville de l'adresse principale | `platform.agencies.view` |

- Filtres (liste blanche, **lus avant tout accès au modèle**) : `filter[kyc]` prend **une** valeur parmi `to_review` (dossier `submitted`), `expiring` (vérifié, échéance ≤ 30 j), `missing` (aucun dossier ou `pending`) — `to_review` et `missing` réservés à `platform.kyc.view` ; `filter[upgrade]=pending` (`super_admin` ; 422 sinon), `filter[plan]=<code>`, `filter[trial_ending]=7` (essai qui finit sous 7 jours) ; recherche étendue à **NINEA et RCCM** (`CaseInsensitive`, échappée). Tri : ajoute `-revenue_30d`, `-last_activity_at`, et **`attention`** (défaut neuf : KYC soumis, puis passage en cours, puis essai qui finit, puis activité) — chaque tri départagé par `id`.
- `meta.counts: {kyc_to_review, kyc_expiring, upgrade_pending, suspended, trial_ending}` (ignorent le filtre qu'ils comptent, gardent la recherche) ; `upgrade_pending` **absent** hors `super_admin`, `kyc_to_review` absent sans `platform.kyc.view`.

### 3. Fiche d'agence — `GET admin/agencies/{agency}` et deux lectures neuves

- `show` gagne `kyc` (même forme que la liste), `plan` (idem, plus `fee_pct_effective`, `current_period_end`), `pending_decisions: [{kind: kyc_submitted|upgrade_pending|kyc_expiring, since|due_at, target: {type, id}}]` (**filtrées par geste** : `kyc_*` exige `platform.kyc.view`, `upgrade_pending` le `super_admin` ; liste vide sinon, jamais d'élément refusé), `legal: {legal_name, ninea_masked, rccm}` (`platform.agencies.view`) et `legal.ninea` **en clair au seul `super_admin`** (clé absente sinon). `primary_admin` (déjà réservé à `platform.users.view`, `readsPeople`) gagne `phone` ; le `viewer` ne le reçoit toujours pas.
- `GET admin/agencies/{agency}/history` (`platform.agencies.view`) : la frise de l'agence depuis `activity_log` — inscription, KYC (soumis, vérifié, rejeté, expiré), passages, suspensions et levées, changements de plan et clôtures — paginée, `{event, at, causer: {id, name}|null, detail}` ; `causer` et libellés résolus par le résolveur par lot de [TCK-3077](TCK-3077-journal-d-audit-en-phrases-et-phrase-d-une-action.md) (`App\Services\Audit\ActivityLabels` ; **s'il n'existe pas encore, il s'écrit ici au même contrat**, comme le prévoit TCK-3038). **Non-fuite** : `causer` (une personne : membre de l'agence ou opérateur) est **absent** hors `super_admin` — même règle que les actions de l'équipe de TCK-3038 ; les événements KYC autres que « vérifié » et « expiré » sont absents sans `platform.kyc.view`. **Liste blanche d'événements** et de `detail` par événement : un motif de suspension se lit, aucune donnée personnelle d'un membre n'y figure.
- `GET admin/agencies/{agency}/money` (**`super_admin`**) : `{payments_30d: {count, amount}, payouts: {pending_amount, last_paid_at}, credits_balance, active_boosts}` — lu des services existants (`PaymentSupervisionService`, `PlatformPayout`, portefeuille de crédits, mise en avant) ; **re-mesurer** chaque source, une valeur sans source **n'est pas inventée** (clé omise, noté dans les notes).
- `GET admin/agencies/{agency}/team` (inchangé, `platform.users.view`) gagne par membre `last_login_at`, `two_factor_enabled`, et des rôles **en liste de codes** que le front traduit — **re-mesurer** la forme actuelle (l'audit a lu à l'écran « agency_admin customer » : deux pastilles ou une chaîne, à établir).

### 4. Abonnement d'une agence

- `POST admin/agencies/{agency}/subscription/cancel` **exige `reason`** (5 à 500 caractères), journalisé dans `super_admin_subscription_cancelled`. **Le second facteur est de [TCK-3070](TCK-3070-geste-de-plateforme-recapitulatif-puis-second-facteur.md)** (qui met `AgencySubscriptionController@store|cancel|updateOverrides` dans `STEP_UP`) : ce ticket ne le refait pas.
- `GET admin/agencies/{agency}/subscription/preview?plan_id=` (`super_admin`) : `{from: {plan, monthly_amount, fee_pct, limits}, to: {…}, over_quota: {properties: n, agents: n}}` — ce que `assign()` **ferait**, calculé par la même fonction que `assign()` (`QuotaResolver::effectiveLimits`), sans rien écrire. `over_quota` = biens publiés et agents actifs au-delà des quotas du plan cible. **Tranché à la rédaction** : le récapitulatif ne dit que ce que le code fait — `cancel()` ne fait que clore (relevé : `AgencySubscriptionService::cancel`, aucun bien dépublié), donc aucune phrase « les biens repassent en brouillon » n'est servie ni écrite.

### 5. File KYC — `GET admin/kyc`

- Filtres neufs : `filter[expiring_within]=30` (vérifiés dont `expires_at` ≤ N jours, borné 1-90) ; `meta.counts: {submitted, expiring_30, pending, decided}` (onglets « À instruire · Expirent sous 30 j · À compléter · Décidés »).
- Par ligne : `waiting_since` (= `submitted_at` pour un soumis), `documents_count` / `documents_required`, `shared_identifiers` (le signal de TCK-601, déjà servi par `show` : le servir à la liste).
- **`POST admin/kyc/{dossier}/remind`** (« Prévenir l'agence ») : notifie les admins actifs (`NotificationCode::KycExpiringSoon`, même cible que `KycExpiryService::remind`), journalise `super_admin_kyc_reminded`, rend `last_reminded_at`. **N'écrit pas** `metadata.expiry_reminders` (les jalons automatiques J-30 / J-7 gardent leur sens) ; écrit `metadata.manual_reminders[]`. Refusé 422 `kyc.remind_too_soon` sous 24 h du précédent. `super_admin` seul (route sans geste).

### 6. Passages en agence — `GET admin/agency-upgrade-requests` et `show`

- L'index **charge `submitter` et `agency.kycDossier`** (fini « User #50 ») : par ligne `submitter: {id, name, city}`, `agency: {id, name}`, `kyc_state` (même énum qu'en § 2), `waiting_days` (**`null` pour une demande tranchée** — aujourd'hui le délai court quel que soit le statut). `filter[kyc_state]`, `meta.counts: {pending, decided}`.
- `show` gagne `offer: {plan: {code, label}, monthly_amount, currency: "XOF", starts: "on_approval"}` — **la même résolution que l'approbation** (`UpgradeOffer::plan()`), jamais un second calcul ; `null` si le plan est indisponible (l'approbation refuserait `agency_upgrade.plan_unavailable` : le front le dit avant). `submitter` y gagne `phone` et `email`.
- **`POST admin/agency-upgrade-requests/{id}/remind-kyc`** (« Relancer pour le KYC ») : notifie le demandeur (notification neuve `AgencyUpgradeKycReminder`, texte au vouvoiement, lien vers son espace KYC), journalise `super_admin_upgrade_kyc_reminded`, rend `last_kyc_reminder_at` (aussi servi par `show`) ; 422 `agency_upgrade.kyc_already_verified` si le KYC l'est, 422 `agency_upgrade.not_pending` si la demande est tranchée, 422 `…remind_too_soon` sous 24 h.

## Contraintes strictes (métier)

- **Non-fuite** (ADR-0047 § 1) : chaque clé réservée est **absente** (pas `null`, pas 0) au niveau qui n'en porte pas le geste ; un filtre ou un compte qui révèle une donnée réservée (passage en cours) est refusé ou absent. Une assertion par niveau.
- Filtres, tris et `include` passent par **liste blanche avant tout accès au modèle** (mémoire : `include=unguard`) ; `sort=unguard` → 422.
- Montants décimaux en chaîne (principe 3) ; instants par `BaseResource::instantOnWire`.
- **Pas de régression** : filtres `status`, `is_verified`, `created_from/to`, tris existants de la liste (TCK-390, TCK-1742, TCK-1138) ; `members_count` vivant (alias `live_properties_count`, piège PostgreSQL) ; `suspend` / `reinstate` et leurs motifs (ADR-0048) ; refus KYC concurrents (`staleDecision`) ; liens signés de 15 min (TCK-1024) ; journal des consultations (`PersonalDataAccessLogger`) sur chaque lecture neuve de données personnelles (`primary_admin.phone`, `submitter.phone`) ; `pending-count`.
- Tests : la classe du module (ADR-0140), pas une classe par ticket.

## Delta à produire

- [x] 1a : routes `verify` / `unverify` retirées ; garde de suspension dans `KycWorkflowService::verify`.
- [x] Liste des agences : clés, filtres, tris, `meta.counts`.
- [x] Fiche : `kyc`, `plan`, `pending_decisions`, `legal`, `primary_admin.phone` ; `history` ; `money` ; équipe enrichie.
- [x] Abonnement : `reason` à la clôture ; `subscription/preview`.
- [x] KYC : filtre d'échéance, comptes, champs de ligne, `remind`.
- [x] Passages : index nommé, `kyc_state`, `waiting_days`, `offer`, `remind-kyc` et sa notification (`fr`/`en`/`wo`, `wo` = le français tel quel).
- [x] Événements neufs (`super_admin_kyc_reminded`, `super_admin_upgrade_kyc_reminded`) : hors du catalogue alertable (**tranché à la rédaction** : relancer n'est pas un incident) ; leurs libellés de journal (`fr`/`en`/`wo`) ajoutés là où le front traduit les événements.
- [x] **Les écrans actuels suivent, dans ce même ticket** (patron de TCK-3070) : sans changement, le retrait de `verify`/`unverify` et le `reason` obligatoire de `cancel` casseraient les cartes, la fiche et `AdminAgencySubscriptionPanel` jusqu'à TCK-3083/3084. Donc : `agency-moderation.ts` ne propose plus `verify` ni `unverify` (cartes et bande de la fiche), et « Clore l'abonnement » ouvre une confirmation avec un champ motif envoyé en `reason` — sans autre changement d'écran.

**Second facteur — tranché à la rédaction** : `KycController@verify|reject|remind` et `AgencyUpgradeRequestController@approve|reject|remindKyc` **n'entrent pas** dans `ProtectedActions::STEP_UP`. Chacun touche **un** objet, et le KYC est le geste urgent du téléphone (décision 2 de la famille 08) ; leur protection est le récapitulatif de l'effet (TCK-3085, TCK-3086) et la 2FA de session exigée sur `/api/admin` (TCK-589). Le récapitulatif-puis-second-facteur de TCK-3070 vaut pour les gestes de toute la plateforme et pour l'abonnement (déjà au `STEP_UP` par TCK-3070). Les deux routes de relance sont déclarées là où `ProtectedActionsCoverageTest` recense les actions mutantes de `/api/admin/*` (**re-mesurer** la liste d'exemption et son format), avec le motif « prévenir n'engage ni argent ni accès ».

## Critères d'acceptation

- [x] AC1 — `POST admin/agencies/{id}/verify` et `/unverify` rendent 404 (route absente). Une agence **suspendue** dont le KYC soumis est vérifié reste `suspended` avec `is_verified = true` ; une agence `inactive` passe `active`. Ablation : retirer la garde → le premier cas rougit.
- [x] AC2 — Liste, par niveau : `viewer` reçoit `kyc`, `plan`, `revenue_30d`, **pas** `pending_upgrade` ni `meta.counts.upgrade_pending` (clés absentes) ; `filter[upgrade]=pending` → 422 pour `viewer` et `support`. Ablation : retirer le filtrage par geste → rouge.
- [x] AC3 — `filter[kyc]=to_review` rend exactement les agences au dossier `submitted` ; `sort=attention` place une agence au KYC soumis avant une agence à passage en cours, avant une agence en essai qui finit, avant les autres ; deux pages successives ne répètent aucune agence.
- [x] AC4 — Fiche : `viewer` ne reçoit ni `primary_admin` ni `legal.ninea` ni `money` (403 sur `money`) ; `pending_decisions` est vide pour lui même quand un KYC est soumis ; `super_admin` reçoit `{kind: "kyc_submitted"}` et `{kind: "upgrade_pending"}` sur un jeu connu.
- [x] AC5 — `history` d'une agence suspendue puis rétablie rend, dans l'ordre, l'inscription, `kyc_verified`, `super_admin_agency_suspended` (avec son motif), `super_admin_agency_reinstated`, avec les **noms** des auteurs ; aucune ligne d'un événement hors liste blanche.
- [x] AC6 — `cancel` sans `reason` → 422 ; avec, l'activité porte le motif. `preview` vers un plan à 40 biens pour une agence à 52 biens publiés rend `over_quota.properties = 12` et n'écrit rien (aucune ligne d'`agency_subscriptions` créée ni close).
- [x] AC7 — KYC : `filter[expiring_within]=30` rend un dossier vérifié expirant dans 12 j et pas un dossier expirant dans 45 j ; `remind` notifie les admins actifs, ne modifie pas `metadata.expiry_reminders` (le rappel automatique J-7 part toujours au passage suivant), et un second appel dans l'heure rend 422.
- [x] AC8 — Passages : l'index rend `submitter.name` (jamais d'identifiant seul) et `kyc_state` ; une demande approuvée a `waiting_days: null` ; `show.offer.monthly_amount` est égal au prix du plan que l'approbation pose (test croisé : approuver, puis comparer à l'abonnement créé). `remind-kyc` sur un KYC vérifié → 422.
- [x] AC9 — `viewer` et `support` reçoivent 403 sur `remind`, `remind-kyc`, `preview`, `money` (`PlatformRoutesDefaultDenyTest` à jour).
- [x] AC10 — **Non-fuite du KYC et de l'historique** : `viewer` et `support` reçoivent `kyc` réduit (`{state, expires_at}`, ni `dossier_id` ni `submitted_at`) sur une agence au dossier soumis, qui se lit `not_verified` ; `filter[kyc]=to_review` → 422 ; `history` sans `causer` et sans `kyc_rejected`. Ablation : servir `kyc` complet ou `causer` à tous → rouge.
- [x] AC11 — **Les écrans actuels ne cassent pas** : sur l'arbre de ce ticket, la carte et la fiche d'une agence non vérifiée ne proposent ni « Vérifier » ni « Dévérifier », et « Clore l'abonnement » envoie `reason` (tests front sur les composants actuels). Ablation : remettre `verify` dans `agency-moderation.ts` → rouge.

## Livraison

- 1a : routes `verify`/`unverify` retirées (404) ; `KycWorkflowService::verify` ne lève pas une suspension. Front : cartes et bande de la fiche ne proposent plus que `suspend`/`reinstate` ; « Clôturer » ouvre `ConfirmActionDialog` avec motif (`billing.agencySubscription.closeDialog.*`).
- Liste : `kyc` complet (kyc.view) ou réduit (`AgencyKycState`), `plan`, `revenue_30d` (`AgencyRevenue`, partagé avec la tuile), `city`, `pending_upgrade` (super_admin) ; filtres `kyc`/`upgrade`/`plan`/`trial_ending` en liste blanche ; tris `attention`, `revenue_30d`, `last_activity_at` ; `meta.counts` par niveau.
- Fiche : `kyc`, `plan`, `pending_decisions`, `legal`, `primary_admin.phone` ; `GET history` (liste blanche d'événements et de détails, `causer` au super_admin) ; `GET money` ; `team[].two_factor_enabled`.
- Abonnement : `reason` exigé à la clôture et journalisé ; `GET subscription/preview` (sans écriture).
- KYC : `filter[expiring_within]`, `meta.counts`, `waiting_since`/`documents_count`/`documents_required`, `POST remind` (24 h, `metadata.manual_reminders`, `super_admin_kyc_reminded`).
- Passages : index nommé (`submitter`, `agency`, `kyc_state`, `waiting_days`, `filter[kyc_state]`, `meta.counts`), `show.offer` par `UpgradeOffer::plan()`, `submitter.phone`, `last_kyc_reminder_at` ; `POST remind-kyc` + `AgencyUpgradeKycReminderNotification`.
- Écarts : le tri `attention` ne range KYC/passage qu'aux niveaux qui les lisent (non-fuite) ; les événements de passage de la frise sont réservés au super_admin ; `remind` refuse un dossier sans échéance (`kyc.remind_without_expiry`) ; les routes `remind*` n'ont pas d'entrée ProtectedActions (couverture structurelle de `/api/admin`) ; libellés `super_admin_agency_(un)verified` ajoutés pour l'historique existant.
- Ablations (rouges, restaurées, md5 vérifié) : garde de suspension, `pending_upgrade`/`kyc` complet/filtre upgrade pour tous, `causer`/événements KYC pour tous, `legal.ninea`/`pending_decisions` sans geste, délais de relance KYC et passage, `expiry_reminders` touché, `verify` remis côté front.

## Hors périmètre

- Les pages (TCK-3083 à TCK-3086) ; le second facteur de l'abonnement (TCK-3070).
- Une file « comptes signalés » ; le revenu par agence au-delà de 30 jours ; l'export de la liste.
- Le portefeuille de crédits détaillé (famille 10, TCK-3049) : la fiche n'en lit que le solde.

## Notes d'implémentation

_(à remplir par implementing-specs)_
