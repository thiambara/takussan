---
id: TCK-3047
title: "Rapports : le rapport du mois en tête (revenu de la plateforme ventilé — commissions, abonnements, crédits — encaissé, agences, biens), quatre onglets renommés, mois en clair, fidélité et parcours de location corrigés — et le revenu ventilé dans l'API"
status: todo
phase: P1
family: full
estimate: L
wave: 102
created: 2026-12-03
updated: 2026-12-03
depends_on: [TCK-3036, TCK-3037, TCK-3041]
blocks: []
spec_refs:
  features:
    - "docs/features.md#25-reporting--tableaux-de-bord"
  models: []
tags: [front, back, console, super-admin, rapports, revenu, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Un associé, un investisseur ou un comptable (niveau Lecture) ouvre Rapports et lit **sans toucher un contrôle** le revenu **réel** de la plateforme du mois — commissions sur les flux, abonnements, crédits vendus —, l'encaissé pour les agences, les agences et les biens, chacun avec sa variation sur le mois précédent. Aujourd'hui « Revenu » ne compte que les abonnements (100 000 F), 65 fois moins que les commissions (6 501 007 F sur 30 jours, mesuré le 2026-12-03). Chantier D de l'[audit 10](../../../qa/audit-ux-2026-11/10-console-argent.md#6-rapports--super-adminreports), décisions **5a** et **7a** retenues. La page est rangée dans la famille **Accueil** du rail (ADR-0142 § 4) et ouverte aux trois niveaux.

## Contrat de données

**Re-mesurer avant d'implémenter** (relevé du 2026-12-03, par lecture). `ReportingController` (`admin.php`, groupe `platform.reports.view`, tout niveau) : `growth`, `revenue`, `cohorts`, `funnel`, `{report}/export` ; `PlatformReportingService::revenue` rend par intervalle `mrr`, `arr`, `active_subscriptions`, `mrr_trialing` — **ni commission, ni encaissé** ; `PlatformMetricsSnapshotter::flowsBetween($from, $to)` calcule déjà `gmv` (encaissé : loyers, séjours, pénalités réglées) et `fees` (commissions, `platform_fee_pct_at_payment`, pénalités réglées par la plateforme) — c'est la source de « Take rate » et de `platform_fees_30d` de l'accueil. `funnel` compte quatre populations **indépendantes** sur la période (49 réservations demandées pour 23 annonces). `cohorts` rend une ligne par mois même de taille 0.

**API (prescriptif) :**

1. **Revenu ventilé** — `revenue` : chaque intervalle gagne `commissions` et `collected` (= `flowsBetween(début, fin)`, **la même fonction**, jamais une seconde formule), `subscriptions` (= le `mrr` existant), `credits_sold`, `revenue` (= `commissions + subscriptions + credits_sold`), chaînes décimales ; `mrr`, `arr`, `active_subscriptions` restent. `credits_sold` vaut `null` : **Tranché à la rédaction** — aucun crédit n'a de prix tant que la phase 2 d'ADR-0061 n'existe pas (les lots `purchase` n'ont pas de montant) ; le front l'écrit « pas encore en vente », jamais « 0 F ». `ROW_SCHEMA_VERSION` incrémenté (cache). L'export « revenue » porte les nouvelles colonnes.
2. **Le mois** — `GET /api/admin/reports/month?month=YYYY-MM` (défaut : mois courant à l'heure de Dakar), même groupe de geste : `{period, revenue: {total, commissions, subscriptions, credits_sold}, collected, agencies: {total, verified, trialing}, properties_published, users, previous: {…mêmes clés…}}`, `previous` = le mois précédent **à la même date** pour le mois en cours, le mois entier sinon. **Un seul calcul avec le `month` de l'accueil** (TCK-3038) : un service commun (`MonthlyFigures` ou l'extension de `SystemMetricsService` qu'écrit TCK-3038, selon celui qui fusionne d'abord) ; test croisé d'égalité sur le même mois.
3. **Parcours emboîté** — `funnel` : base = annonces publiées sur la période ; « réservations demandées » = réservations créées sur la période **sur ces biens** ; « confirmées » = parmi celles-ci ; « baux signés » = baux signés sur la période sur les biens qui ont une réservation confirmée de l'étape précédente (**à re-mesurer** : s'il existe un lien bail ↔ réservation, l'employer). Chaque ligne gagne `rate_from_previous` ; `conversion_rate` = baux / annonces de la base. Clés `stage` inchangées ; cache versionné.
4. **Cohortes** : inchangées côté API.
5. Tests : la classe du module (ADR-0140) — revenu ventilé sur un jeu connu (un loyer encaissé à 3 % → commission attendue), égalité `month` / accueil, emboîtement (une réservation sur un bien non publié dans la période n'est pas comptée), `viewer` et `support` → 200.

## Direction UX / Artistique

- Maquette : `/fr/playground/maquettes?p=console-f10-rapports&a=a` — écrans « Revenu (super-admin) », « Croissance », « Fidélité des agences (aucune inscription sur 12 mois) », « Parcours de location (emboîté) », « Niveau Lecture (Khady Sy) : la même page », « Niveau Support : la même page », « Chargement », « Calcul refusé (plage trop large) », « Parcours vide (7 derniers jours) » — **référence non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- `PageDeConsole` : titre « Rapports » (plus « Reporting plateforme »), sous-titre « Comment va la plateforme, ce mois et depuis un an · à jour à HH:MM » (plus « Lecture seule super-admin »), pastille du niveau pour Lecture et Support ; actions : mois (« Novembre 2026 ▾ »), « Comparer à octobre », « Exporter ».
- **`SousNavigation` « Activité · Vitesse du site »** (TCK-3037) au-dessus : l'onglet « Activité » est cette page ; l'onglet « Vitesse du site » et son contenu appartiennent à la **famille 13** (maquette `console-f13-vitesse`), pas à ce ticket.
- **Bandeau du mois** : Revenu de la plateforme (total, variation, ventilation Commissions sur les flux · Abonnements · Crédits vendus) · Encaissé pour les agences (« Loyers et séjours, via Takussan ») · Agences (« 2 vérifiées · 1 en essai ») · Biens publiés (utilisateurs dessous) ; variation en `success` quand elle monte.
- Onglets renommés **Revenu · Croissance · Fidélité des agences · Parcours de location** (`?tab=` gardé, valeurs d'URL inchangées : `revenue`, `growth`, `cohorts`, `funnel`) ; Revenu : barres empilées commissions + abonnements sur 12 mois, table Mois · Commissions · Abonnements · Crédits vendus · Revenu · Sur le mois précédent.
- **Mois en clair** partout (« nov. 2026 », jamais « 2026-11 » ; « nov. 2026 · 29 j » pour un mois partiel) ; « Total : » à la française ; « revenu mensuel récurrent » avec « MRR » en infobulle ; « Exporter » (plus « Exporter CSV ») ; « e-mail ».
- Fidélité : **état vide** « Aucune agence inscrite sur les 12 derniers mois. » quand toutes les cohortes sont de taille 0 ; branche d'erreur (« momentanément indisponible »), comme les autres onglets depuis TCK-389.
- Parcours : barres relatives à la **première** étape, pourcentage d'étape à étape, phrase « 17 % des annonces publiées mènent à un bail ».
- **Téléphone** : bandeau du mois en grille 2 × 2, puis le graphique pleine largeur ; contrôles de plage repliés.
- `<title>` « Rapports · Console Takussan ». `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| « Crédits vendus 0 F » | « Crédits vendus · pas encore en vente » | donnée : aucun prix de crédit avant la phase 2 d'ADR-0061 (Tranché à la rédaction) |
| Pas de rangée « Activité · Vitesse du site » sur les écrans f10 | la rangée de `SousNavigation` au-dessus du bandeau | (3) incohérence entre maquettes : `console-f13-vitesse` la porte et dit que f10 doit la porter |
| Chiffres et variations | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Ouverte aux trois niveaux, la même page** : aucun lien du bandeau ne mène à une page fermée au niveau (chaque `href` passe par l'inventaire, TCK-3035) — pour `viewer` et `support`, un chiffre n'est pas un lien vers `/payouts` ou `/plans`.
- **Le revenu est vrai** : la somme affichée est celle de l'API (le front n'additionne pas) ; les commissions du mois = `flowsBetween` sur le même mois (test croisé front-API sur un double, et test API).
- **Export** : ouvert aux trois niveaux (inchangé) ; s'il devait être réservé, le bouton disparaît pour le niveau, il n'est jamais grisé sans le dire.
- **Pas de régression** (inventaire de l'audit) : `?tab=` (rechargement fidèle, lien de l'accueil vers Revenu, TCK-595) ; un seul graphique monté (une requête) ; Croissance : métrique Agences / Utilisateurs / Annonces, 3 / 6 / 12 mois **et plage libre** (« Appliquer », « Effacer la plage »), « Comparer à la période précédente » avec l'avertissement de durées inégales (TCK-361, TCK-388) ; mois partiels marqués ; refus du plafond de 60 intervalles rendu (TCK-389, écran « Calcul refusé ») ; carte de chaleur des cohortes (taux arrondi visible, taux au dixième dans le nom accessible) ; export qui porte la fenêtre affichée (téléchargé ou envoyé par e-mail s'il est volumineux) ; montants XOF sans décimales en `tabular-nums`.

## Delta à produire

- [x] API : revenu ventilé, `reports/month`, parcours emboîté, versions de cache, export ; tests.
- [x] Front : `ReportingShell` et ses onglets refaits dans `PageDeConsole` ; bandeau du mois ; formats de mois ; état vide et erreur des cohortes ; parcours ; `generateMetadata`.
- [x] Références gelées de `console-f10-rapports` a=a et entrée dans `references/retenues.json`.
- [x] Tests front (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — API, jeu connu (un loyer de 1 000 000 F encaissé en novembre à 3 %, un abonnement Pro actif à 50 000 F) : `reports/month?month=2026-11` rend `revenue.commissions` « 30000.00 », `subscriptions` « 50000.00 », `total` « 80000.00 », `credits_sold` `null`. Ablation : retirer les commissions du total → rouge.
- [x] AC2 — `reports/month` et le `month` de l'accueil (TCK-3038, s'il est fusionné) rendent les mêmes valeurs sur le même mois ; sinon le test vise le service commun.
- [x] AC3 — Parcours : une réservation sur un bien publié **hors** période n'est pas comptée ; chaque `count` ≤ celui de l'étape d'avant (propriété testée sur un jeu aléatoire borné).
- [x] AC4 — Front `viewer` : le bandeau s'affiche à l'ouverture, sans clic, avec « Revenu de la plateforme » et sa ventilation ; aucun lien vers `/super-admin/payouts`, `/plans`, `/payments` dans la page (assertion par inventaire).
- [x] AC5 — Aucune clé de mois brute (`/\b20\d\d-\d\d\b/`) dans le texte rendu des onglets Revenu et Croissance ; « Lecture seule super-admin », « Reporting », « funnel » absents du DOM (fr).
- [x] AC6 — Fidélité : 12 cohortes de taille 0 → l'état vide, pas de grille ; lecture en 500 → « momentanément indisponible », pas l'état vide. Ablation : retirer la branche d'erreur → rouge.
- [x] AC7 — `?tab=revenue` rouvert recharge l'onglet Revenu ; le lien de l'accueil y mène toujours.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3047.json` : les neuf écrans de l'approche a (personas `super_admin`, `viewer`, `support`), état reproduit, rôles des composants, zones identiques, alias ; références **gelées par ce ticket**.
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1280, les quatre blocs du bandeau tiennent sur une rangée sans troncature des montants ; à 360, 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- L'onglet « Vitesse du site » (`web-vitals`, TCK-3025) : famille 13.
- Le prix des crédits et leur vente (phase 2 d'ADR-0061).
- Le rapport en lecture continue (approche B).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **API** : `MonthlyFigures` (`GET /api/admin/reports/month`) — le mois courant RELIT `PlatformMetricsSnapshotter::month()` de TCK-3038 (un seul calcul, `previous` compris) ; un mois passé = mois entier (`flowsBetween`, `subscriptionRevenueAt` en fin de mois, comptes de l'instantané du dernier jour, `null` sans ligne). `revenue` : `commissions`, `collected`, `subscriptions`, `credits_sold` (`null`), `revenue` par ligne ; `funnel` emboîté + `rate_from_previous`, période `7d` ; `ROW_SCHEMA_VERSION` 4 (le funnel la porte désormais). Tests dans `PlatformReportingTest` (le test « 4 stages » remplacé).
- **Front** : `ReportingShell` dans `PageDeConsole` (titre, sous-titre « à jour à », pastille de niveau, mois, « Comparer à », « Exporter » de l'onglet actif), `BandeauDuMois`, revenu en barres empilées + table ventilée, mois en clair (`mois.ts`), fidélité vide/indisponible, parcours emboîté, `generateMetadata`. `ReportingShell.test.tsx` réécrit au harnais ; `RevenueChart.test.tsx` et `EtatsVides.test.tsx` absorbés (ADR-0140).
- **Ablations** : total sans commissions → AC1/AC2 rouges ; parcours sans `whereIn(property_id)` → AC3 rouges ; cohortes sans branche d'erreur → AC6 rouge ; bandeau qui additionne → test « total de l'API » rouge ; lien `/super-admin/payouts` dans le bandeau → AC4 rouge (viewer et support).
- **Écarts assumés** : chaque étape du parcours compte des ANNONCES (sinon AC3 est faux dès deux demandes sur un bien) ; le défaut de `?tab=` est Revenu (premier onglet de la maquette ; `?tab=growth` rouvre Croissance) ; « Comparer à <mois> » montre le mois précédent dans le bandeau (la comparaison des séries reste dans Croissance ; Revenu n'en a plus) ; la `SousNavigation` dit « Rapports · Vitesse du site » et non « Activité » (renommer l'onglet dans l'inventaire renommait aussi la page dans la palette, la barre du téléphone et « Réservé ») ; barres du parcours en `bg-primary` plein (contraste 4,5:1, la maquette a /80) ; « Voir sur 5 ans » absent (cohortes ≤ 24 mois).
- **Fidélité** : 27 références gelées (`console-f10-rapports` a, 9 écrans × 3), fiche `TCK-3047.json`. Écran 0 relevé : 1440 `36 conformes · 42 écarts · 33 absents · 14,12 %`, 1280 `28 · 35 · 33 · 14,17 %`, téléphone `10 · 20 · 17 · 18,12 %` — relevés avant la reprise des tailles du bandeau (rem littéraux) ; restants : données, appariement des montants par libellé, contrôles de plage de Revenu, typographie des briques (`SousNavigation`). **Fidélité non soldée** : AC-F2 à F6 (360/768/1024 non mesurés ; 390, 1280 et 1440 sans débordement sur les quatre onglets).

