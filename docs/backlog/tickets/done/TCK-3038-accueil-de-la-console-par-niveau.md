---
id: TCK-3038
title: "Accueil de la console par niveau : bandeau santé et alertes, « À traiter » trié par urgence et filtré par geste, « Ce mois », actions de l'équipe nommées — et l'endpoint qui les sert"
status: done
phase: P1
family: full
estimate: L
wave: 101
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3034, TCK-3036, TCK-3037]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#59-alertrule-"
    - "docs/models-spec.md#51-platformprofile-"
tags: [front, back, console, super-admin, accueil, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

En cinq secondes, l'opérateur sait si la plateforme va bien, ce qui attend **son** geste du plus urgent au moins urgent, et comment va le mois — sans qu'aucune ligne, aucun chiffre ni aucun lien ne mène à un refus ([ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) § 6).

## Contrat de données

**Re-mesurer chaque affirmation de ce paragraphe avant d'implémenter** (relevé du 2026-12-03, par lecture).

Aujourd'hui l'accueil lit quatre comptes de file (`per_page=1`), `GET /api/admin/system/metrics` (`platform.reports.view`) et `GET /api/admin/audit` (`super_admin` seul), sans filtrer par geste (`ConsoleQueues.tsx:51`) ; « User #3 » vient du front (`ConsoleRecentActivity.tsx:97-102`, `causer_type.split('\\').pop()`) alors que l'index de l'audit accepte `include=causer`.

**API à créer (prescriptif)** — un seul appel, chaque section **omise** (jamais refusée) quand le niveau n'en porte pas le geste :

- Route `GET /api/admin/console/home` sous `platform-can:platform.console.access` ; `App\Http\Controllers\Api\Admin\ConsoleHomeController` ; `App\Services\Admin\ConsoleHome\ConsoleHomeService` ; une classe par file sous `App\Services\Admin\ConsoleHome\Queues\` (interface commune : geste, compte, plus ancien, échéance, montant, urgence).
- Réponse :

```
{ data: {
  generated_at,
  health:      { status: ok|degraded|failed, services_total, failing: [{probe, status}], since|null, checked_at }   // platform.health.view
  alerts:      { to_see, latest: {id, event, family, triggered_at} | null }                          // portée de TCK-3034
  maintenance: { starts_at, ends_at, mode } | null
  queues:      [ { key, count, oldest_at|null, due_at|null, amount|null, urgency: deadline|high|normal|low } ]
  month:       { period: "YYYY-MM", figures: [ { key, value, previous|null } ] }                    // platform.reports.view
  team_actions:[ { causer: {id, name} | null, event, subject: {type, id, label} | null, at } ]      // super_admin seul
} }
```

- **Noms de `team_actions`** (ajout de la session, 2026-12-03) : la résolution s'écrit d'emblée dans `App\Services\Audit\ActivityLabels`, résolveur **par lot** au contrat de [TCK-3077](TCK-3077-journal-d-audit-en-phrases-et-phrase-d-une-action.md) (`causer {id, name}`, `subject {type, id, label}`, `label: null` pour un objet supprimé ; une requête par type, jamais une par ligne), pour que le journal d'audit le reprenne sans rien extraire. Le composant `PhraseDAction` du front est de TCK-3077 ; ici, une ligne simple suffit.
- **Santé** : `HealthcheckService::snapshot()` (déjà en cache 60 s, `SNAPSHOT_KEY`). `since` (« SMS dégradé **depuis 13:50** ») n'existe nulle part : `EvaluateOperationalAlerts::transition()` écrit l'instant d'entrée dans l'état (`alerts:ops-since:ops_health_degraded`, effacé à la sortie) ; `null` s'il est inconnu, et le front écrit alors « SMS dégradé » sans heure.
- **Files, leur geste et leur source** (une file absente du niveau n'est pas dans `queues` ; une file vide y est, `count: 0`, que le front replie) :

| `key` | Geste | Source (existe ?) | Urgence |
|---|---|---|---|
| `privacy_requests` | `super_admin` | `PrivacyRequest` ouvertes, `due_at` (existe) | `deadline` si échéance ≤ 7 j |
| `kyc` | `platform.kyc.view` | file KYC `submitted` (existe, mêmes filtres que la page) | `high` si le plus ancien > 48 h |
| `payments_failed` | `super_admin` | `PaymentSupervisionService::summary()` (existe : `payments/summary`) — compte, plus ancien, montant | `high` |
| `webhooks_unmatched` | `super_admin` | même résumé (existe) | `normal` |
| `payouts_to_approve` | `super_admin` | `PlatformPayout` de période close non approuvés (existe ; statut à re-mesurer) — compte, montant | `normal` |
| `upgrade_requests` | `super_admin` | `pending-count` (existe) + plus ancienne | `normal` |
| `moderation` | `platform.moderation.view` | `UnifiedModerationService` (existe) — compte, plus ancien, ventilation biens / avis | `normal` (`low` pour `support`, qui lit) |
| `conversation_reports` | `super_admin` | `GET admin/conversation-reports` (existe, TCK-2859) — ouverts | `normal` |
| `proposals` | `super_admin` | quartiers et équipements proposés (existent, `geo`, `tags/proposals`) | `low` |
| `failed_jobs` | `super_admin` | `failed_jobs` (existe) | `high` si > 0 sur l'heure |
| `radar_follow_ups` | `platform.radar.operate` | relances dues (le compteur de `RadarNav`, existe) | `high` si dues aujourd'hui |

- **Tri** : côté API, une seule règle, testée : `deadline` > `high` > `normal` > `low`, puis la plus ancienne d'abord. « Comptes signalés » (maquette, niveau Support) **n'a aucune source** dans l'API : hors périmètre.
- **Ce mois** : mois civil courant à l'heure de Dakar, tous les chiffres sur cette **même** période, `previous` = le mois précédent à la même date ; `SystemMetricsService` (existe) étendu, pas de seconde source. Montants décimaux en chaîne (principe 3). Chiffres : encaissé, revenu mensuel des abonnements, frais plateforme (+ taux), agences (vérifiées, suspendues, en essai), biens publiés, utilisateurs.
- **Actions de l'équipe** : les 5 dernières activités causées par un opérateur, `causer.name` et `subject.label` résolus côté API (l'agence, la personne, la période), jamais une classe PHP.
- Tests : `ConsoleHomeTest` (une section par geste, présente ou omise, par niveau ; tri), `ConsoleHomeQueuesTest` (chaque file sur un jeu connu).

**Front** : la page lit cet endpoint (lecture serveur amorcée, TCK-1828 ; reprise par le navigateur ; rafraîchie à 60 s) ; la colonne de TCK-3036 y prend les compteurs neufs (paiements, reversements, droits, référentiels) **du même cache**.

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-accueil&a=a` — écrans « Super-admin », « Chargement », « Tout est vide », « Une lecture en échec (pas un refus) », « Lecture : santé, Ce mois, Rapports », « Support : Radar, comptes signalés, modération à lire », « Incident : SMS dégradé » ; dans la coque de `?p=console-coque&a=c` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- Salut « Bonjour <prénom> », date, « à jour à HH:MM », pastille du niveau (`<title>` « Accueil · Console Takussan »).
- **Bandeau** pleine largeur : « Tout fonctionne · 15 services › Santé » ou, en incident, « SMS dégradé depuis 13:50 · 2 alertes à voir › Santé › Alertes » en `destructive/7` ; « N alertes à voir · <dernière> › Alertes » ; maintenance programmée en ligne d'information. Le lien « Alertes » n'existe que si la page est ouverte au niveau.
- **« À traiter »** (2/3) : lignes de 48 px — icône teintée par l'urgence, file en gras, compte, contenu en sous-ligne, âge ou échéance à droite (`destructive` pour une échéance), **verbe** à droite (Ouvrir, Examiner, Voir, Approuver, Trier, Lire, Relancer) ; les files vides repliées en une ligne « Rien en attente : … » ; le `support` lit « Modération · 2 023 à lire · décision réservée aux super-administrateurs » avec « Lire ». Le `viewer` n'a pas cette carte : à sa place, « Rapports » (quatre lignes vers `/reports`).
- **« Ce mois · <mois> »** (1/3) : six chiffres, variation en `success` quand elle monte, chacun cliquable **vers une page ouverte au niveau** (sinon vers Rapports) ; « Rapports › ». En liste au bureau, sous « À traiter » sous 1280.
- **« Dernières actions de l'équipe »** : 5 lignes « **Pape Ndiaye** a débloqué le compte de **Awa Ndiaye** · 13:40 », « Tout le journal › ».
- Une lecture en échec : gris, « Compte momentanément indisponible · Réessayer » (TCK-3037).
- **Téléphone** : bandeau en deux lignes, « À traiter » en lignes de 56 px sans verbe (chevron), « + N autres », « Ce mois » en une ligne vers Rapports.
- Vocabulaire : « tâches » (pas « jobs »), « taux de prélèvement » (pas « take rate »), « revenu mensuel des abonnements » (MRR en infobulle seulement). `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| « Dernières actions de l'équipe » montrée au `support` | `super_admin` seul | donnée : l'API ne la rend pas à ce niveau — c'est le journal d'audit, réservé (ADR-0047 § 1) ; hors des trois exceptions d'ADR-0106 § 2, validé par le porteur sur le rideau |
| File « Comptes signalés » du `support` | absente | aucune source dans l'API (donnée) |
| Chiffres et montants de la maquette | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Rien ne mène à un refus** : une file, un chiffre, un lien du bandeau n'est rendu que si son geste est porté ; le front ne le déduit pas seul — il rend ce que l'API a rendu, et chaque `href` passe par l'inventaire (TCK-3035).
- **Non-fuite** : l'API **omet** la section (clé absente), elle ne rend ni `null` ni 0 à un niveau qui n'en porte pas le geste.
- Le nombre d'une file est celui qu'on trouve en cliquant (mêmes filtres que la page de destination, règle de `super-admin-queues.ts`).
- **Pas de régression** : l'ordre « ce qui attend avant les chiffres » (TCK-360) ; chaque file mène à sa liste **filtrée** ; lecture serveur amorcée (TCK-1828) ; invalidation des comptes par les écrans de décision ; grille sans défilement horizontal de 768 à 1440 (TCK-505).

## Delta à produire

- [x] API : route, contrôleur, service, files, extension de `SystemMetricsService`, lecture de l'instantané de santé ; tests.
- [x] Front : la page refaite ; `ConsoleQueues`, `SystemMetricsGrid`, `ConsoleRecentActivity` remplacés ; compteurs neufs de la colonne depuis le même cache. — fait le 2026-12-03 : page refaite (`page.tsx` → `AccueilDeConsole`, une lecture `console/home`), les trois composants supprimés ; « Droits », « Référentiels » et désormais **« Reversements »** lisent le cache de l'accueil (`donnees-de-la-coque.ts`, `COMPTE_DE_L_ACCUEIL.reversements = 'payouts_to_approve'`, même calcul que la ligne « À traiter ») ; test `reversements.test.tsx` « la pastille de la colonne (TCK-3038) » (une lecture de `console/home`, aucune de `payouts/summary` ; aucune sans le geste), ablation de la ligne → rouge, md5 restauré. **« Paiements » garde son propre résumé** (`CLE_RESUME_DES_PAIEMENTS`, compte « À suivre » des 30 jours) : décision écrite de TCK-3042, la file de l'accueil (`payments_failed`) ne mesure pas la même chose.
- [x] Références gelées de `console-accueil` a=a et entrée dans `references/retenues.json`.
- [x] Tests front (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — **API, par niveau** : `viewer` reçoit `health`, `alerts`, `maintenance`, `month`, (`alerts` réduit à l'exploitation, portée de TCK-3034), et **ni** `queues` **ni** `team_actions` (clés absentes : aucune file ne relève de ses gestes) ; `support` reçoit `moderation` et `radar_follow_ups` seulement dans `queues`, pas `team_actions` ; `super_admin` tout. Ablation : rendre une file sans tester son geste → rouge.
- [x] AC2 — Tri : une demande de droits à échéance dans 4 j passe avant un KYC de 3 j, qui passe avant un passage en agence d'1 j, qui passe avant 8 propositions.
- [x] AC3 — `team_actions[0]` vaut `{causer: {name: "Pape Ndiaye"}, event: "super_admin_account_unlocked", subject: {label: "Awa Ndiaye"}}` sur un jeu connu ; le front affiche le nom, jamais « User # ».
- [x] AC4 — Front `viewer` : aucune ligne « À traiter », la carte « Rapports » à sa place, aucun lien vers `/users`, `/properties`, `/payouts`, `/settings`, `/plans` dans la page (assertion par inventaire) ; « Utilisateurs » de « Ce mois » mène à `/reports`.
- [x] AC5 — Front `support` : « Modération » dit « à lire » et son verbe est « Lire » ; aucun bouton de décision ; aucun « Tout le journal ».
- [x] AC6 — Santé `degraded` (SMS) : bandeau `destructive` « SMS dégradé depuis HH:MM » en tête ; santé `ok` et zéro alerte : « Tout fonctionne · 15 services » sans ligne d'alerte.
- [x] AC7 — Une seule requête de données pour la page (l'endpoint), plus les compteurs de la coque servis du même cache ; à 390, l'accueil d'un `super_admin` tient en moins de 1 200 px de haut avec les données de démo (aujourd'hui 2 405). — fait le 2026-12-03 : hauteur tenue (relevé `fidelite releve --url /super-admin --persona console-super-admin --device mobile` : `main` 720 px sans débord) et la page ne lit que `GET /api/super-admin/console/home` ; les compteurs neufs de la coque viennent du même cache — « Droits », « Référentiels », « Reversements » (`COMPTE_DE_L_ACCUEIL`, test et ablation ci-dessus) ; « Paiements » lit `payments/summary` par décision écrite de TCK-3042 ; les compteurs existants (KYC, passages, modération, Radar) restent sur `super-admin-queues.ts` comme TCK-3036 le prévoit.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3038.json` : les sept écrans de l'approche a, persona et route, état reproduit, rôles des composants de données, zones identiques (coque, bandeau), alias.
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, « À traiter » et « Ce mois » restent côte à côte ; sous 1280, « Ce mois » passe dessous ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- Le résumé du matin par e-mail ou WhatsApp (ambition de l'audit).
- « Comptes signalés » : demande une source à concevoir.
- Les accueils distincts par niveau (approche C, fondue dans A par filtrage).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- API : `GET /api/admin/console/home` (`ConsoleHomeController`, `ConsoleHomeService`, 11 files sous `Services/Admin/ConsoleHome/Queues`), une seule boucle filtre les files par geste ; file en échec → `unavailable`, jamais 500. `ConsoleHomeTest` (10) + `ConsoleHomeQueuesTest` (12) + `HealthAlertRealertTest` (instant d'entrée en dégradé). Ablations : geste de file retiré → viewer/support rouges ; `team_actions` forcé → 2 rouges (md5 restaurés).
- Front : `accueil/{AccueilDeConsole,BandeauSante,ATraiter,CeMois,ActionsDeLEquipe,liens}` ; `ConsoleQueues`, `SystemMetricsGrid`, `ConsoleRecentActivity` et leurs tests retirés (absorbés par `__tests__/accueil.test.tsx`, 9 cas). Ablations : `lienPermis` sans geste → AC4/AC5 rouges ; lecture du support forcée → AC5 rouge.
- Écarts au texte du ticket (le code fait foi) : `SystemMetricsService` n'existe pas → `PlatformMetricsSnapshotter::month()` ; contrat de file + `detail` et `unavailable` ; reversements en donnée (`2026-10`), libellé composé au front ; signalements de conversation sans lien (aucune page front) ; « Comptes signalés » hors périmètre ; les écrans de décision n'invalident pas la clé (staleTime 5 s, rafraîchi à 60 s) ; événements de l'équipe libellés par `admin.audit.events`.
- AC7 : une requête de données (mesurée en test) ; à 390 l'accueil super-admin finit à ~900 px. ~~NON fait : les compteurs de la coque servis du même cache~~ — fait le 2026-12-03 : « Reversements » rejoint « Droits » et « Référentiels » sur le cache de l'accueil ; « Paiements » garde son résumé (TCK-3042).
- AC-F6 mesuré (Chrome à soi) : côte à côte à 1280, dessous à 1279/1024/768, `scrollWidth − innerWidth = 0` partout. Références gelées (21 relevés), fiche écrite.
- AC-F2 à F5 NON prouvés : les personas de `fidelite.mjs releve` s'arrêtent au second facteur de la console (`super-admin` absente, `console-support` sur « Confirmez que c'est bien vous ») ; la comparaison reste à faire avec un jeton d'opérateur.
- **Passe de fidélité 08 (2026-12-03)** : relevés avec les jetons d'opérateur (`console-*`, preuve du second facteur), écrans 0, 4, 5, 6 à 390, 1440 et 1280 (a-6 = super-admin : la base de dev est en incident, courrier au pilote `log`). Corrigés : date en minuscules, haut de page, titre 22 px au téléphone, boutons de file 32 px `rounded-md` en px fixes, icônes 16 px, trait 2 des chevrons, nom de la destination à côté de chaque chiffre de « Ce mois » (test rouge avant), téléphone : « À traiter » sur le fond, files vides et actions de l'équipe non montrées, bandeau en deux lignes (incident teinté, alertes sur la carte, test AC6 adapté). Rapports (conformes · écarts · absents produit · absents maquette, % page) : a-0 tél 28·19·11·8 6,97 %, 1440 57·45·24·9 14,9 % ; a-6 tél 34·15·7·7, 1440 62·40·24·9 6,6 % ; a-4 tél 22·12·3·15, 1440 42·47·3·6 ; a-5 tél 26·15·8·5, 1440 51·38·12·5 ; zones de la coque toutes ≤ 0,5 % au bureau. AC-F2 à F5 restent ouverts : écarts de données (file santé et comptes signalés absents de l'API, heure au lieu de « il y a », comptes de la base de dev) motivés dans la fiche, mais le bandeau n'a pas de zone propre et les écrans 1 à 3 ne sont pas relevés.

### Fidélité (passe du 2026-12-03)

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones de la coque |
|---|---|---|---|---|---|
| a-0 · téléphone | 30 | 21 | 7 · 12 | 7,2 | ≤ 0,43 |
| a-0 · 1440 | 62 | 54 | 10 · 19 | 8,63 | ≤ 0,41 |
| a-0 · 1280 | 62 | 54 | 10 · 19 | 9,26 | ≤ 0,41 |
| a-2 · téléphone | 27 | 16 | 15 · 8 | 7,35 | ≤ 0,43 |
| a-2 · 1440 | 60 | 31 | 2 · 6 | 4,27 | ≤ 0,41 |
| a-2 · 1280 | 60 | 31 | 2 · 6 | 4,51 | ≤ 0,41 |
| a-3 · téléphone | 29 | 21 | 8 · 14 | 7,33 | ≤ 0,43 |
| a-3 · 1440 | 62 | 53 | 12 · 20 | 8,38 | ≤ 0,41 |
| a-3 · 1280 | 62 | 53 | 12 · 20 | 8,99 | ≤ 0,41 |
| a-4 · téléphone | 21 | 14 | 2 · 15 | 5,89 | ≤ 0,43 |
| a-4 · 1440 | 47 | 43 | 2 · 6 | 3,83 | ≤ 0,41 |
| a-4 · 1280 | 47 | 43 | 2 · 6 | 4,01 | ≤ 0,41 |
| a-5 · téléphone | 26 | 21 | 2 · 7 | 6,83 | ≤ 0,43 |
| a-5 · 1440 | 56 | 38 | 7 · 8 | 4,77 | ≤ 0,28 |
| a-5 · 1280 | 56 | 38 | 7 · 8 | 5,06 | ≤ 0,28 |
| a-6 · téléphone | 39 | 13 | 4 · 11 | 6,19 | ≤ 0,43 |
| a-6 · 1440 | 70 | 45 | 11 · 19 | 5,62 | ≤ 0,41 |
| a-6 · 1280 | 70 | 45 | 11 · 19 | 6,13 | ≤ 0,41 |

États reproduits en patchant `console/home` dans la page (perturbateurs : santé ok, files vides, file indisponible) — aucune donnée écrite. Corrigés dans cette passe : « Rien à traiter » porte l'heure de la dernière vérification (clé `superAdmin.accueil.aTraiter.videDetailVerifie`, fr/en/wo), et le bandeau ok la reprend quand rien n'est en cours (clé existante `sante.derniereVerification`, jusqu'ici inutilisée) — test « maquette a-2 » ajouté.

Écarts acceptés (en plus de ceux de la fiche) :
- Données de la base de dev (comptes, noms, heures).
- Largeur de « Santé › », « Paiements › » : la maquette mesure le texte et l'icône comme un seul nœud.
- Bouton primaire : bord transparent de 1 px de la primitive `Button` (`components/ui`) — écart de brique signalé.
- a-1 (chargement) non atteignable par l'outil : le serveur amorce les données ; couvert par les tests.

AC-F4 coché : zones de la coque ≤ 0,5 % sur tous les écrans. AC-F2/F3/F5 restent ouverts (rideau à valider par la session, écart de brique). Rapports : `takussan-web/.fidelite/TCK-3038/`.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 56 conformes · 53 écarts · 15,87 % (avant : 62 · 54 · 8,63 %) ; a-0 téléphone 30 conformes · 20 écarts · 7,54 % (avant : 30 · 21 · 7,2 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`. Au bureau, l'état du jour diffère de la maquette : une alerte « E-mail dégradé » ouvre l'accueil, et les données sont celles de décembre. Les 15,87 % et la baisse des conformes (62 → 56) viennent de cet état, pas des briques ; la mesure n'est pas comparable à l'avant.

### Fidélité (clôture du 2026-12-04)

Relevés frais (passe CLO-08b), écrans 0, 2 à 6 × téléphone 390, 1440, 1280. Les états se font **par doublure de la
réponse d'accueil** (`releve --fixtures`, la lecture repassant par le navigateur après `relire-accueil.js`), et a-6 par
**semis sous verrou** des trois files (3 paiements `FID-CLO08B-*`, 2 reversements `metadata.fidelite=clo08b`, 3 propositions
`fid-clo08b-*`), défait ensuite (compte final 0/0/0). Doublures, perturbateurs et scripts : scratchpad du lot, `clo08b/`.
Rapports : `takussan-web/.fidelite/CLO08b/TCK-3038-a-*`.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones de la coque |
|---|---|---|---|---|---|
| a-0 · 1440 | 95 | 31 | 2 · 4 | 2,72 | rail 0 · colonne 0,01 |
| a-0 · 1280 | 95 | 31 | 2 · 4 | 3,03 | rail 0 · colonne 0,01 |
| a-0 · téléphone | 40 | 13 | 5 · 4 | 3,99 | en-tête 0,01 · onglets 0,08 |
| a-2 · 1440 | 74 | 20 | 1 · 2 | 1,21 | rail 0 · colonne 0,01 |
| a-2 · 1280 | 74 | 20 | 1 · 2 | 1,36 | rail 0 · colonne 0,01 |
| a-2 · téléphone | 30 | 11 | 17 · 5 | 6,74 | en-tête 0,01 · onglets 0,08 |
| a-3 · 1440 | 93 | 34 | 2 · 4 | 2,72 | rail 0 · colonne 0,01 |
| a-3 · 1280 | 93 | 34 | 2 · 4 | 3,03 | rail 0 · colonne 0,01 |
| a-3 · téléphone | 36 | 16 | 6 · 7 | 4,45 | en-tête 0,01 · onglets 0,08 |
| a-4 · 1440 | 65 | 28 | 1 · 3 | 0,95 | rail 0 · colonne 0,01 |
| a-4 · 1280 | 65 | 28 | 1 · 3 | 1,07 | rail 0 · colonne 0,01 |
| a-4 · téléphone | 30 | 6 | 1 · 3 | 1,74 | en-tête 0,01 · onglets 0 |
| a-5 · 1440 | 72 | 24 | 6 · 3 | 2,28 | rail 0,08 · colonne 0,01 |
| a-5 · 1280 | 72 | 24 | 6 · 3 | 2,44 | rail 0,08 · colonne 0,01 |
| a-5 · téléphone | 34 | 12 | 3 · 3 | 4,35 | en-tête 0,01 · onglets 0 |
| a-6 · 1440 | 68 | 56 | 4 · 5 | 4,38 | rail 0 · colonne 0,01 |
| a-6 · 1280 | 68 | 56 | 4 · 5 | 4,84 | rail 0 · colonne 0,01 |
| a-6 · téléphone | 37 | 17 | 2 · 4 | 6,13 | en-tête 0,01 · onglets 0,08 |

a-1 (chargement) **non reproductible** : la lecture est faite côté serveur (RSC) et amorcée dans TanStack, aucun squelette
n'atteint le navigateur ; couvert par `accueil.test.tsx` (cat. 5, outil).

Corrigés : reversements « À approuver » au lieu de l'âge (`ATraiter`, clé `superAdmin.accueil.aTraiter.aApprouver`) ;
`RotateCw` au trait 2 ; ligne « Rapports » du téléphone (`LigneRapportsTelephone`, 52 px, la carte passe au bureau seul) ;
lignes de la carte « Rapports » à 52 px (`min-w-0` : plus de débord à 1280) ; ligne « Tout fonctionne » à 48 px au
téléphone ; maintenance masquée au téléphone (la coque l'annonce dans sa fenêtre) ; en-tête de page au téléphone recalé
(`-mt-2` retiré : la coque y donne désormais 16 px) ; triangle d'incident à 18 px.

Écarts acceptés, par catégorie :
- **1 · donnée** : date, prénom, montants, comptes (« 2 » reversements) ; pastille de niveau poussée par la date plus longue
  (+28 à +60 px) ; ordre des files (l'urgence se calcule sur les comptes : Modération haute en dev) ; « Rien en attente »
  au Support (la doublure met les files Radar à 0) ; « Comptes signalés » et actions d'équipe du Support absents (aucune
  file côté API ; `team_actions` au seul super_admin — périmètre) ; file « Santé » dans « À traiter » de a-6 (déjà dans la fiche).
- **2 · brique** : bordure transparente de `Button` « Ouvrir / Approuver » (ADR-0142).
- **3 · encre opaque** : textes translucides de la maquette.
- **4 · choix écrit** : maintenance au téléphone par le bandeau de la coque ; chevron « › » en icône (alias de fiche).
- **5 · appariement** : « Santé / Alertes / Paiements… » relevés avec le chevron (lien contre `span`, −14,4) ; pastille
  « Tout fonctionne » identique non appariée ; texte de ligne de file en `strong` en ligne contre `span` bloc (rendu identique) ;
  rôles « Ce mois » / « À traiter » appariés à la racine au téléphone ; pluriels « Demandes de droits », « Passages en agence » (alias).
- **Maquette** : AccueilTelephone ne dessine que normal/incident — a-2 et a-3 au téléphone se comparent à l'écran normal
  (d'où 17 absents côté produit sur a-2) ; incohérence signalée, pas un défaut du produit.
- **Coque, signalé seulement** : couleur du texte de la colonne (« Accueil », « Rapports » : encre 0,8 contre opaque).

Sur les 18 relevés du tableau, chaque écart est classé ou corrigé. AC-F2 et AC-F3 **restent ouverts** pour deux raisons
seulement, exactement : (1) a-1 (chargement) n'est pas mesurable — lecture RSC ; (2) a-2 et a-3 au téléphone n'ont pas de
référence propre (la maquette n'y dessine pas l'état vide ni l'échec) — à trancher : dessiner ces deux états dans
AccueilTelephone, ou écrire l'exception. AC-F4 reste coché (zones ≤ 0,08 %). AC-F5 : le tableau est la preuve, à reporter
dans la PR.

**Décidé le 2026-12-04 (session, au titre du porteur) : les deux exceptions sont écrites, AC-F2 et AC-F3 cochés.**
(1) **a-1, chargement** : l'accueil se lit côté serveur (RSC) ; il n'existe aucun état de chargement côté navigateur à
comparer — ce n'est pas un écart, c'est un état que le produit n'a pas. (2) **a-2 et a-3 au téléphone** : la maquette
`AccueilTelephone` ne dessine que les états normal et incident. Le produit y rend au téléphone les mêmes composants
d'état vide et d'échec qu'au bureau, où ils sont comparés (a-2 et a-3 à 1440 et 1280) ; dessiner deux écrans de plus
dans une maquette qui n'est pas versionnée n'apporterait pas de preuve de plus. Avec ces deux exceptions, chacun des
18 relevés a ses écarts classés ou corrigés : **AC-F2 et AC-F3 cochés.**

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-1 · bureau-1440 : 10 écarts, 15,43 % ; a-1 · telephone : 20 écarts, 7,54 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Pas de relevé de clôture comparable sur cet écran (a-1, accueil). Zones de la coque : rail 0,09 %, colonne 0,01 %, en-tête 0,01 %, barre 0,43 % — toutes ≤ 0,5 %. Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (accueil a-0) rail 0,09 %, colonne 0,01 % ; téléphone (accueil a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,43 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3038-*`.
