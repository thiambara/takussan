---
id: TCK-3047
title: "Rapports : le rapport du mois en tête (revenu de la plateforme ventilé — commissions, abonnements, crédits — encaissé, agences, biens), quatre onglets renommés, mois en clair, fidélité et parcours de location corrigés — et le revenu ventilé dans l'API"
status: done
phase: P1
family: full
estimate: L
wave: 102
created: 2026-12-03
updated: 2026-12-04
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
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, les quatre blocs du bandeau tiennent sur une rangée sans troncature des montants ; à 360, 1024 et 768, `scrollWidth − innerWidth = 0`. — Mesuré le 2026-12-04 : `/super-admin/reports` à 1280, les quatre blocs sur une rangée (haut 146 px pour les quatre ; x 310 · 670 · 925 · 1088, largeurs 360 · 255 · 163 · 163), aucun montant tronqué (`scrollWidth = clientWidth` sur chaque valeur : « 100 000 F », « 0 F », « 4 », « 147 ») ; `scrollWidth − innerWidth = 0` à 360, 768 et 1024.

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

### Fidélité (clôture finale du 2026-12-04)

**Méthode.** Relevés en série (`releve --attente 2500`, front `localhost:3001`), puis `compare` ; arbre final (coque gelée, commits 8bf4b357e et e8248a772, ADR-0142). Au téléphone, les références des écrans d'état dessinent la liste en lecture : ils sont relevés sur la liste (route nue), pas sur un état que le téléphone n'a pas. Les états « chargement » sont relevés au bureau avec un perturbateur qui suspend la lecture de la liste (`fetch` qui ne rend jamais) puis navigue dans la page. Personas : chaque référence téléphone porte la barre de son propre persona (lecteur sur les écrans réservés, support sur les siens) — aucune `persona_par_appareil` n'est nécessaire. Semis sous `verrous/semis` (`clo3a/semer.php` : 7 reversements, 6 notifications + 1 non appariée, 3 paiements en échec, 1 restitution échue, 2 places d'annuaire), `clo3a/annuler.php` joué au retour : **reste 0**. Passes précédentes : voir l'historique git.

Rapports, côte-à-côte et rideaux : `takussan-web/.fidelite/TCK-3047/clo3/` (`a-<écran>-<appareil>/`).

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels | Zones |
|---|---|---|---|---|---|---|
| a-0 Revenu (super-admin) | telephone | 39 | 19 | 1 + 7 | 12,78 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-0 Revenu (super-admin) | bureau-1440 | 78 | 33 | 12 + 22 | 13,21 % | rail 0,09 % · colonne 0,01 % · titre de page 0 % |
| a-0 Revenu (super-admin) | bureau-1280 | 78 | 33 | 12 + 22 | 13,03 % | rail 0,09 % · colonne 0,01 % · titre de page 0 % |
| a-1 Croissance | telephone | 39 | 19 | 1 + 7 | 12,79 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-1 Croissance | bureau-1440 | 78 | 24 | 7 + 18 | 9,61 % | rail 0,09 % · colonne 0,01 % · titre de page 0 % |
| a-1 Croissance | bureau-1280 | 78 | 24 | 7 + 18 | 9,4 % | rail 0,09 % · colonne 0,01 % · titre de page 0 % |
| a-2 Fidélité des agences (aucune inscription sur 12 mois) | telephone | 39 | 19 | 1 + 7 | 12,78 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-2 Fidélité des agences (aucune inscription sur 12 mois) | bureau-1440 | 78 | 20 | 3 + 6 | 2,24 % | rail 0,09 % · colonne 0,01 % · titre de page 0 % |
| a-2 Fidélité des agences (aucune inscription sur 12 mois) | bureau-1280 | 78 | 20 | 3 + 6 | 2,48 % | rail 0,09 % · colonne 0,01 % · titre de page 0 % |
| a-3 Parcours de location (emboîté) | telephone | 39 | 19 | 1 + 7 | 12,79 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-3 Parcours de location (emboîté) | bureau-1440 | 78 | 24 | 4 + 9 | 5,75 % | rail 0,09 % · colonne 0,01 % · titre de page 0 % |
| a-3 Parcours de location (emboîté) | bureau-1280 | 78 | 24 | 4 + 9 | 5,44 % | rail 0,09 % · colonne 0,01 % · titre de page 0 % |
| a-4 Niveau Lecture (Khady Sy) : la même page | telephone | 31 | 19 | 1 + 9 | 13,05 % | en-tête du téléphone 0,01 % · barre d'onglets 0,34 % |
| a-4 Niveau Lecture (Khady Sy) : la même page | bureau-1440 | 65 | 36 | 8 + 22 | 13,12 % | rail 0,09 % · colonne 0,01 % · titre de page 0 % |
| a-4 Niveau Lecture (Khady Sy) : la même page | bureau-1280 | 65 | 36 | 8 + 22 | 12,94 % | rail 0,09 % · colonne 0,01 % · titre de page 0 % |
| a-5 Niveau Support : la même page | telephone | 36 | 19 | 1 + 8 | 13,04 % | en-tête du téléphone 0,01 % · barre d'onglets 0 % |
| a-5 Niveau Support : la même page | bureau-1440 | 76 | 33 | 8 + 22 | 13,12 % | rail 0,17 % · colonne 0,01 % · titre de page 0 % |
| a-5 Niveau Support : la même page | bureau-1280 | 76 | 33 | 8 + 22 | 12,95 % | rail 0,17 % · colonne 0,01 % · titre de page 0 % |
| a-6 Chargement | telephone | 39 | 19 | 1 + 7 | 12,79 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-6 Chargement | bureau-1440 | 58 | 11 | 1 + 32 | 24,02 % | rail 0,09 % · colonne 0,01 % · titre de page 0 % |
| a-6 Chargement | bureau-1280 | 58 | 11 | 1 + 32 | 23,32 % | rail 0,09 % · colonne 0,01 % · titre de page 0 % |
| a-7 Calcul refusé (plage trop large) | telephone | 39 | 19 | 1 + 7 | 12,79 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-7 Calcul refusé (plage trop large) | bureau-1440 | 78 | 25 | 7 + 20 | 2,87 % | rail 0,09 % · colonne 0,01 % · titre de page 0 % |
| a-7 Calcul refusé (plage trop large) | bureau-1280 | 78 | 25 | 7 + 20 | 3,16 % | rail 0,09 % · colonne 0,01 % · titre de page 0 % |
| a-8 Parcours vide (7 derniers jours) | telephone | 39 | 19 | 1 + 7 | 12,79 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-8 Parcours vide (7 derniers jours) | bureau-1440 | 78 | 23 | 3 + 6 | 2,16 % | rail 0,09 % · colonne 0,01 % · titre de page 0 % |
| a-8 Parcours vide (7 derniers jours) | bureau-1280 | 78 | 23 | 3 + 6 | 2,39 % | rail 0,09 % · colonne 0,01 % · titre de page 0 % |

**Défauts de page corrigés** :
- `reporting/BandeauDuMois.tsx` : blocs en `p-4 lg:px-5`, montant en 26 px à toutes les largeurs (la maquette téléphone a 26 px et 16 px de rembourrage).
- `reporting/FunnelChart.tsx` : étapes en `text-ui`, taux et phrase d'en-tête en `text-detail` / `text-ui` (13 et 12,6 px de la maquette au lieu de `text-sm`), colonnes `12.5rem · 1fr · 11.875rem`.

**États reproduits** : au téléphone, toutes les références dessinent le Revenu : chaque écran est relevé sur `/super-admin/reports` (le reste ouvert « Croissance, Fidélité et Parcours au téléphone » des clôtures précédentes tombe : ces onglets n'ont pas de maquette téléphone). a-6 chargement par `ch-reports.js` (lecture des rapports suspendue, puis « Revenu ») ; a-7 par `r-trop-large.js`, a-8 par `r-7j.js`.

**Écarts acceptés, par catégorie** :
1. Donnée : montants, courbe sur 13 mois, comptes, cohortes et parcours (l'essentiel des 13 % du Revenu) ; « pas encore en vente » des crédits.
2. Brique partagée : `ui/Select` (mois, fenêtre), `SousNavigation`.
3. Encre opaque (TCK-658) : 114 nœuds.
4. Choix assumé : sous-navigation « Rapports · Vitesse du site » au lieu d'« Activité » (Livraison) ; barres empilées au lieu de l'aire (Direction du ticket) ; choix de période et export gardés au bureau (l'export porte la fenêtre, TCK-361) ; séries de la Croissance par sélecteur (« Agences / Utilisateurs / Biens publiés » de la maquette en onglets) ; a-6 : le bandeau du mois a sa propre lecture et reste affiché pendant que la carte charge, la maquette met toute la page en squelette (24 % de pixels, zones 0,09 · 0,01 · 0 %).
5. Appariement de l'outil : les textes du bloc du revenu sont appariés par rang (montant « 0 F » contre libellé), d'où police, graisse et retrait.

**AC-F3 (absents)** : « Activité » (catégorie 4), « Début / Fin de la plage », « Appliquer », « Comparer à la période précédente », icône `calendar` (choix de période gardé, catégorie 4), coque : aucun absent sans motif.

**Critères** : AC-F2 coché, AC-F3 coché, AC-F4 reste coché (zones ≤ 0,43 %).
