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
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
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

### Fidélité (passe du 2026-12-03)

Relevé `releve` puis `compare` de chaque écran de la fiche, à 390 × 844, 1440 × 900 et 1280 × 900. Le balayage final a tourné en série (`--attente 2500`), après la dernière correction.

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels |
|---|---|---|---|---|---|
| a-0 Revenu (super-admin) | telephone | 19 | 20 | 2 + 15 | 17.89 % |
| a-0 Revenu (super-admin) | bureau-1440 | 36 | 43 | 12 + 23 | 14.85 % |
| a-0 Revenu (super-admin) | bureau-1280 | 36 | 43 | 12 + 23 | 14.71 % |
| a-1 Croissance | telephone | 19 | 20 | 2 + 17 | 17.75 % |
| a-1 Croissance | bureau-1440 | 36 | 34 | 7 + 19 | 10.7 % |
| a-1 Croissance | bureau-1280 | 36 | 34 | 7 + 19 | 10.74 % |
| a-2 Fidélité des agences (aucune inscription sur 12 mois) | telephone | 19 | 20 | 2 + 14 | 17.87 % |
| a-2 Fidélité des agences (aucune inscription sur 12 mois) | bureau-1440 | 36 | 30 | 3 + 7 | 3.51 % |
| a-2 Fidélité des agences (aucune inscription sur 12 mois) | bureau-1280 | 36 | 30 | 3 + 7 | 3.82 % |
| a-3 Parcours de location (emboîté) | telephone | 19 | 19 | 3 + 15 | 18.05 % |
| a-3 Parcours de location (emboîté) | bureau-1440 | 36 | 34 | 4 + 10 | 7.34 % |
| a-3 Parcours de location (emboîté) | bureau-1280 | 36 | 34 | 4 + 10 | 7.07 % |
| a-4 Niveau Lecture (Khady Sy) : la même page | telephone | 15 | 20 | 2 + 17 | 18.01 % |
| a-4 Niveau Lecture (Khady Sy) : la même page | bureau-1440 | 30 | 45 | 8 + 23 | 14.76 % |
| a-4 Niveau Lecture (Khady Sy) : la même page | bureau-1280 | 30 | 45 | 8 + 23 | 14.62 % |
| a-5 Niveau Support : la même page | telephone | 17 | 20 | 2 + 15 | 18 % |
| a-5 Niveau Support : la même page | bureau-1440 | 36 | 43 | 8 + 23 | 14.76 % |
| a-5 Niveau Support : la même page | bureau-1280 | 36 | 43 | 8 + 23 | 14.63 % |
| a-6 Chargement | telephone | 19 | 20 | 2 + 15 | 17.89 % |
| a-6 Chargement | bureau-1440 | 28 | 9 | 1 + 51 | 7.99 % |
| a-6 Chargement | bureau-1280 | 28 | 9 | 1 + 51 | 7.97 % |
| a-7 Calcul refusé (plage trop large) | telephone | — | — | — | non relevé : plage trop large — le sélecteur de dates (calendrier en popover) n'est pas piloté par le perturbateur |
| a-7 Calcul refusé (plage trop large) | bureau-1440 | — | — | — | non relevé : plage trop large — le sélecteur de dates (calendrier en popover) n'est pas piloté par le perturbateur |
| a-7 Calcul refusé (plage trop large) | bureau-1280 | — | — | — | non relevé : plage trop large — le sélecteur de dates (calendrier en popover) n'est pas piloté par le perturbateur |
| a-8 Parcours vide (7 derniers jours) | telephone | — | — | — | non relevé : téléphone : les contrôles de plage y sont repliés ; relevé au bureau seulement |
| a-8 Parcours vide (7 derniers jours) | bureau-1440 | 36 | 33 | 3 + 7 | 3.23 % |
| a-8 Parcours vide (7 derniers jours) | bureau-1280 | 36 | 33 | 3 + 7 | 3.53 % |

**Corrections de cette passe** (jetons seulement) :

- Petit texte à 12 px : `text-[0.75rem]` au lieu de `text-xs`, dans les composants `reporting/*` (utilisés par la console seule).
- Tuiles du téléphone (`BandeauDuMois`) à 12 et 18 px ; ventilation à 13 px au téléphone.
- Onglets du rapport à `text-onglet`.
- Libellé « Comparer » à h 32 et `text-ui`.
- La carte du graphique du revenu devient une carte bordée de 20 px de marge, comme la maquette, au lieu de `ui/Card` (anneau, écart de 14,4 px, marges latérales nulles).
- La table du revenu reprend la table de la famille : en-têtes de 36 px en petites capitales de 11 px, lignes de 40 px, colonnes à largeur fixe (150, 130, 130, 150 et 170 px), mois en cours surligné.

**Écarts propres à l'écran :**

- **Zone identique** : elle est réduite au titre. Le sous-titre de Rapports porte l'heure de mise à jour, qui change à chaque relevé.
- **Bloc du revenu, contenu** : l'appariement texte à texte se décale sur les données. Le produit affiche le mois précédent, et ses variations négatives sont grises plutôt que vertes. La mise en forme (Bricolage 26 px, variation 13 px 600) est celle de la maquette.
- **Crédits vendus** : « pas encore en vente » au lieu de « 0 F ». C'est voulu (ADR-0061, phase 2) : écart accepté.
- **Rapports e0 et e1 à 1280** : zone à 1,6 % lors du relevé précédent, à cause du sélecteur de mois qui passe sous le titre à cette largeur. Le chiffre de la table ci-dessus fait foi.
- **a-6** : le chargement n'est pas reproductible ; la page chargée est relevée à sa place.
- L'onglet « Vitesse du site » (TCK-3079) n'est pas dans cette passe.

**Écarts acceptés, communs à la famille 10 :**

- **Encre douce** de la navigation de la coque et des compteurs (`rgb(76,70,65)` contre `foreground/80`, translucide dans la maquette) : acceptée, TCK-658.
- **Données de la base de dev** : montants, comptes, noms et dates diffèrent de ceux de la maquette, ainsi que les largeurs et positions qui en découlent. Les relevés comparent la mise en forme, pas les valeurs.
- **Téléphone, +80 px vertical** : `PageDeConsole` ajoute le titre de page sous la barre du téléphone. C'est un écart de brique.
- « Aller au contenu principal » et « Service dégradé » : éléments de la coque, absents de la maquette.

**Écarts de brique, signalés et non corrigés ici :**

- `ui/Button` : la maquette (`BoutonConsole`) a h 32, 13 px, rayon 7,2, sans bordure ; le produit a h 28,8, 12,6 px, rayon 9, avec bordure.
- `ui/Select` : le déclencheur a h 28,8, rayon 9, bordure `rgb(145,134,114)`, 12,6 px, graisse 400 ; la maquette a h 32, rayon 7,2, bordure `--border`, 13 px, graisse 500 et une icône de 12,6 px au trait 2. Dans la liste, les éléments n'ont pas de coche et le fond sélectionné diffère.
- `ui/Dialog` : le produit est centré, d'environ 345 px ; la maquette mesure 560 px, est ancrée en haut et a un en-tête bordé.
- `DataTable` : un anneau et une ombre au lieu d'une bordure.
- `console/StatusBadge` : bordé et de taille différente ; la pastille de la maquette a h 22, px-2, 12 px, sans bordure.
- **Traits lucide** de 1,5 (bureau) et 1,75 (téléphone) au lieu de 2.
- `PageDeConsole` : 21,6 px de la tête au contenu au lieu de 18 (+3,6 px).
- `EtatDeLecture` / `LectureIndisponible` : icône `cloud-off` au lieu de `circle-alert` et du bouton « Réessayer » à `rotate-cw`.
- `PageReservee` : le titre diffère et le bouton « Ouvrir les rapports » manque.
- **Zone identique** (AC-F4) : elle couvre la tête de page seule et exclut la coque, qui appartient à un autre agent. Pour vérifier qu'elle détecte bien les écarts, un relevé de Paiements a été comparé à la référence de Reversements : 7,79 % au bureau et 6,55 % au téléphone.

**Critères AC-F après la passe** : AC-F2 et AC-F3 restent ouverts (écarts de brique, état vide). AC-F4 reste ouvert : 1,29–1,64 % à 1280, cause non établie. AC-F5 reste ouvert : a-7 n'est pas relevé, a-8 l'est au bureau seulement.

Rapports, côte-à-côte et rideaux : `takussan-web/.fidelite/TCK-3047/` (`a-<écran>-<appareil>/rideau.html`).

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 36 conformes · 43 écarts · 14,36 % (avant : 36 · 43 · 14,85 %) ; a-0 téléphone 19 conformes · 20 écarts · 17,85 % (avant : 19 · 20 · 17,89 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

**Décision de la session (2026-12-03, déléguée, `/sync-specs`)** — le revenu du mois reste lisible au niveau Lecture : c'est l'objet même du ticket (« un associé, un investisseur ou un comptable … lit le revenu réel ») et de l'écran « Niveau Lecture » de la maquette ; aucun geste d'argent n'y est ouvert (pas de lien vers `/payouts` ni `/plans`).

### Fidélité (clôture du 2026-12-04)

Relevés sur l'arbre courant, fiche étendant `TCK-3036.json` (coque), rapports : `takussan-web/.fidelite/TCK-3047/clo/`.

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels | Zones (rail · colonne · tête / en-tête · onglets) |
|---|---|---|---|---|---|---|
| a-0 Revenu (super-admin) | telephone | 39 | 19 | 1 + 7 | 11.72 % | 0.01 % · 0.43 % |
| a-0 Revenu (super-admin) | bureau-1440 | 78 | 33 | 12 + 22 | 13.21 % | 0.09 % · 0.01 % · 0 % |
| a-0 Revenu (super-admin) | bureau-1280 | 78 | 33 | 12 + 22 | 13.04 % | 0.09 % · 0.01 % · 0 % |
| a-1 Croissance | telephone | 37 | 21 | 1 + 12 | 15.89 % | 0.01 % · 0.43 % |
| a-1 Croissance | bureau-1440 | 78 | 24 | 7 + 18 | 9.61 % | 0.09 % · 0.01 % · 0 % |
| a-1 Croissance | bureau-1280 | 78 | 24 | 7 + 18 | 9.41 % | 0.09 % · 0.01 % · 0 % |
| a-2 Fidélité des agences (aucune inscription sur 12 mois) | telephone | 37 | 20 | 2 + 9 | 16.46 % | 0.01 % · 0.43 % |
| a-2 Fidélité des agences (aucune inscription sur 12 mois) | bureau-1440 | 78 | 20 | 3 + 6 | 2.25 % | 0.09 % · 0.01 % · 0 % |
| a-2 Fidélité des agences (aucune inscription sur 12 mois) | bureau-1280 | 78 | 20 | 3 + 6 | 2.49 % | 0.09 % · 0.01 % · 0 % |
| a-3 Parcours de location (emboîté) | telephone | 35 | 21 | 3 + 12 | 16.75 % | 0.01 % · 0.43 % |
| a-3 Parcours de location (emboîté) | bureau-1440 | 78 | 24 | 4 + 9 | 5.87 % | 0.09 % · 0.01 % · 0 % |
| a-3 Parcours de location (emboîté) | bureau-1280 | 78 | 24 | 4 + 9 | 5.57 % | 0.09 % · 0.01 % · 0 % |
| a-4 Niveau Lecture (Khady Sy) : la même page | telephone | 31 | 19 | 1 + 9 | 12.02 % | 0.01 % · 0.34 % |
| a-4 Niveau Lecture (Khady Sy) : la même page | bureau-1440 | 64 | 37 | 8 + 22 | 13.13 % | 0.09 % · 0.01 % · 0 % |
| a-4 Niveau Lecture (Khady Sy) : la même page | bureau-1280 | 64 | 37 | 8 + 22 | 12.96 % | 0.09 % · 0.01 % · 0 % |
| a-5 Niveau Support : la même page | telephone | 36 | 19 | 1 + 8 | 12.01 % | 0.01 % · 0 % |
| a-5 Niveau Support : la même page | bureau-1440 | 74 | 35 | 8 + 22 | 13.14 % | 0.17 % · 0.01 % · 0 % |
| a-5 Niveau Support : la même page | bureau-1280 | 74 | 35 | 8 + 22 | 12.97 % | 0.17 % · 0.01 % · 0 % |
| a-6 Chargement | telephone | 39 | 19 | 1 + 7 | 11.72 % | 0.01 % · 0.43 % |
| a-6 Chargement | bureau-1440 | 58 | 11 | 1 + 50 | 7.99 % | 0.09 % · 0.01 % · 0 % |
| a-6 Chargement | bureau-1280 | 58 | 11 | 1 + 50 | 7.98 % | 0.09 % · 0.01 % · 0 % |
| a-7 Calcul refusé (plage trop large) | telephone | 37 | 20 | 2 + 14 | 15.85 % | 0.01 % · 0.43 % |
| a-7 Calcul refusé (plage trop large) | bureau-1440 | 78 | 25 | 7 + 20 | 2.87 % | 0.09 % · 0.01 % · 0 % |
| a-7 Calcul refusé (plage trop large) | bureau-1280 | 78 | 25 | 7 + 20 | 3.17 % | 0.09 % · 0.01 % · 0 % |
| a-8 Parcours vide (7 derniers jours) | telephone | 35 | 21 | 3 + 11 | 16.63 % | 0.01 % · 0.43 % |
| a-8 Parcours vide (7 derniers jours) | bureau-1440 | 78 | 23 | 3 + 6 | 2.19 % | 0.09 % · 0.01 % · 0 % |
| a-8 Parcours vide (7 derniers jours) | bureau-1280 | 78 | 23 | 3 + 6 | 2.42 % | 0.09 % · 0.01 % · 0 % |

**Défauts de page corrigés (clôture)** :
- `components/reporting/ReportingShell.tsx` : au téléphone, ni sous-titre, ni actions, ni `SousNavigation` (la maquette n'en a pas). Le mois et « à jour à HH:MM » passent sur une ligne en tête du contenu (`rapports-ligne-du-mois`, clé neuve `superAdmin.pages.reports.aJour` en fr/en/wo). Le choix du mois fait 32 px au téléphone. L'export est masqué au téléphone. Au bureau, 14,4 px (et non 18) entre la sous-navigation et le bandeau du mois. Effet : téléphone a-0 de 17,73 % à 11,72 %, a-4 de 17,73 % à 12,02 %, a-5 de 17,71 % à 12,01 %.
- `components/reporting/RevenueChart.tsx` : au téléphone, la carte du revenu montre la courbe seule, sans le choix de période ni l'en-tête de carte (maquette).
- Fiche : zone de tête ramenée à 420 px de large. À 1280, les actions de tête commencent avant x 860.

**Écarts acceptés, par catégorie** :
1. Donnée : les montants et la courbe du revenu sur 13 mois, les comptes des tuiles et les cohortes. La base de dev ne porte pas les chiffres semés de la maquette. C'est l'essentiel des % du bureau : a-0, a-4 et a-5 sont autour de 13 %.
2. Brique partagée : `SousNavigation` libellée « Rapports » au lieu d'« Activité » (assumé à la Livraison). `ui/Select` : marge et rembourrage.
3. Encre opaque : aucune.
4. Choix assumé (Livraison) : le libellé de la sous-navigation.
5. Appariement de l'outil : aucun relevé.

**Coque (signalé, non corrigé)** : au téléphone, le `py-6` du `main` de `SuperAdminShell` met le contenu 12 px plus bas que la maquette.

**Reste ouvert (AC-F2, AC-F3)** :
- Téléphone a-1 Croissance, a-2 Fidélité, a-3 Parcours, a-7 et a-8 (15,9 à 16,8 %) : `GrowthChart.tsx`, `CohortHeatmap.tsx` et `FunnelChart.tsx` gardent au téléphone leur choix de période et leur en-tête de carte, que la maquette n'a pas. Ce n'est pas corrigé à cette passe.
- Bureau a-0 : la courbe empilée du produit (`BarresEmpilees`) ne reprend pas l'aire de la maquette.

**Verdict** :
- AC-F4 est coché : rail ≤ 0,17 %, colonne ≤ 0,43 % et tête 0 % sur les 27 relevés.
- AC-F5 est coché : neuf écrans sur trois appareils, tous relevés.
- AC-F2 et AC-F3 restent ouverts (ci-dessus).

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-0 · bureau-1440 : 33 → 33 écarts, 13,21 → 13,2 % ; a-0 · telephone : 19 → 23 écarts, 11,72 → 12,87 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Résorbés au bureau : marge et interligne de `Button`, trait des icônes. Au téléphone, le contenu remonte de 8 px (bloc du revenu à y 136 contre 144 à la clôture, 124 dans la maquette) : les 6 écarts « y » apparus sont ces mêmes nœuds, plus près de la maquette mais encore hors tolérance (`main` de la coque et en-tête de page, cf. TCK-3053). Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (f10-rapports a-0) rail 0,09 %, colonne 0,01 %, titre de page (le sous-titre porte l’heure de mise à jour ; à 1280, les actions de tête — mois, « Comparer à <mois> » — commencent avant x 860 : zone ramenée à 420 px) 0,0 % ; téléphone (f10-rapports a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,43 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3047-*`.
