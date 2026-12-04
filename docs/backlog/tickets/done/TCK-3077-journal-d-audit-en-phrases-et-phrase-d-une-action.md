---
id: TCK-3077
title: "Journal d'audit en phrases : « Mariama Diallo a modifié « Frais de retard » : 5 % → 3 % », panneau avant → après et consultation d'un compte, filtres par famille, auteur et objet — le composant « phrase d'une action » et le contrat des noms d'auteur et d'objet, communs avec l'accueil"
status: done
phase: P1
family: full
estimate: L
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037]
blocks: []
spec_refs:
  features:
    - "docs/features.md#26-audit--traçabilité"
    - "docs/features.md#29-administration--configuration"
  models: []
tags: [front, back, console, super-admin, audit, journal, impersonation, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

« Qui a suspendu cette agence ? », « qui a changé le plafond de révision ? », « qui a vu les données de ce locataire ? » : le `super_admin` y répond **en lisant**, sans export ni identifiant — l'auteur et l'objet sont nommés, ce qui a changé est dit avant → après, et une action faite en consultant le compte d'une personne nomme l'opérateur derrière. La même phrase se lit dans « Dernières actions de l'équipe » de l'accueil ([audit 13](../../../qa/audit-ux-2026-11/13-console-plateforme.md) § 11, chantier D, décision 9a ; [audit 08](../../../qa/audit-ux-2026-11/08-console-coque-et-accueil.md) § 2).

## Contrat de données

**Re-mesurer chaque affirmation avant d'implémenter** (relevé du 2026-12-03, par lecture).

Aujourd'hui : `GET admin/audit` (`CrossTenantAuditController@index`, `super_admin`, aucun geste) rend `id, log_name, event, description, causer_type, causer_id, subject_type, subject_id, properties` (expurgé par `PropertyRedactor`), `created_at` ; filtres `log_name`, `event`, `causer_id`, `causer_type`, `subject_id`, `subject_type` (partiel), `date_from`, `date_to`, `sensitive` ; `include=causer,subject` permis. **`impersonator` n'est pas rendu** : l'activité porte une colonne `impersonator_id` (écrite par `AppServiceProvider.php:926-932`, ADR-0055 § 5), et le type front `impersonator?` (`types/super-admin.ts:385`) n'est jamais rempli. Le front affiche « User #3 · Lease #84 » (`CrossTenantAuditTable.tsx:105-114`, `causer_type.split('\\').pop()`).

### Le contrat des noms — une seule forme, un seul résolveur

**C'est la forme de `team_actions` de TCK-3038**, reprise telle quelle et étendue :

```
{ id, event, log_name, family, at,
  causer:       { id, name } | null,                 // null = le système (tâche, planificateur)
  subject:      { type, id, label } | null,          // type = clé stable (agency, user, property, lease,
                                                    //   payout_period, platform_setting, feature_flag, …), jamais une classe PHP
  impersonator: { id, name } | null,                 // l'opérateur derrière une action faite en consultant un compte
  changes:      [ { field, before, after } ],        // tiré de properties.old / properties.attributes, expurgé ; [] sinon
  properties }                                       // gardé tel quel (expurgé), pour le panneau
```

- **Résolveur unique** `App\Services\Audit\ActivityLabels` : résout un **lot** d'activités (une requête par type d'auteur et d'objet, jamais une par ligne), `label` = le nom que la console affiche ailleurs (agence : nom ; personne : nom complet ; bien : titre ; bail : « Bail · <bien> » ; période de reversement : « Reversements · octobre 2026 » ; réglage : sa clé, traduite côté front). Un objet supprimé rend `label: null` avec `type` et `id`. `CrossTenantAuditController@index` **et** `ConsoleHomeService` (`team_actions`, TCK-3038) l'appellent tous deux. Si TCK-3038 est fusionné avant ce ticket avec une résolution à lui, ce ticket l'**extrait** dans `ActivityLabels` sans changer sa sortie ; s'il ne l'est pas, TCK-3038 l'emploie.
- **`family`** : `accounts | money | settings | account_consultation | moderation | radar | platform` — une table en code `log_name`/`event` → famille ; un événement non rangé rend `platform`, et `AuditFamiliesTest` liste les événements écrits par le code (recensement des `->event('…')`) : un événement neuf non rangé rougit.
- **Filtres neufs** : `filter[family]` ; `filter[impersonated]=1`. **Filtre par objet** : l'écran choisit l'objet par le moteur de « Aller à » (`GET admin/search`, TCK-3036), puis filtre par `filter[subject_type]` + `filter[subject_id]` (existants ; `subject_type` reçoit la clé stable, traduite en classe côté API). **Filtre par auteur** : une liste à recherche qui propose d'abord les opérateurs (source à re-mesurer : la liste de `/super-admin/super-admins`), puis **tout compte** par le moteur de « Aller à », et envoie `filter[causer_id]` (existant) — l'audit range le filtre « ID de l'auteur » parmi ce qui est à garder : **n'importe quel auteur** reste filtrable, seul le champ numérique disparaît. **Filtre par événement** (à garder aussi) : sous « Plus de filtres », une liste des événements **par leur libellé traduit** (`lib/audit-events.ts`), groupés par famille, qui envoie `filter[event]` (existant) ; un événement sans libellé s'y lit sous sa clé. **Tranché à la rédaction** : on garde les deux filtres exacts, sous une autre forme.
- L'export CSV (TCK-601/613) garde ses colonnes. **Tranché à la rédaction** : y ajouter les noms est hors périmètre (le fichier est une preuve brute, ses colonnes sont lues par d'autres outils).
- Tests : `ActivityLabelsTest` (chaque type, objet supprimé, aucune requête par ligne — compte de requêtes sur 25 lignes), `CrossTenantAuditIndexTest` (impersonator, family, changes, filtres), `AuditFamiliesTest`.

### Le composant « phrase d'une action » (front, écrit une fois)

`components/admin/super/PhraseDAction.tsx` — reçoit une activité de la forme ci-dessus et rend :

- « **<auteur>** <verbe et objet> » par un gabarit traduit **par événement** (`lib/audit-events.ts`, TCK-2336, étendu de gabarits à trous `{auteur}`, `{objet}`) : « {auteur} a débloqué le compte de {objet} », « {auteur} a suspendu {objet} », « {auteur} a modifié « {réglage} » : {avant} → {après} » (un seul changement) ;
- `impersonator` : « **<opérateur>**, en consultant le compte de <auteur>, a … » ;
- `causer: null` → « Le système a … » ; `subject.label: null` → le type traduit (« un bien supprimé ») ; événement sans gabarit → « **<auteur>** — <libellé traduit de l'événement> » (jamais la `description` brute, jamais « User # », jamais un nom de classe) ;
- les noms en gras ; l'objet peut être un lien vers sa fiche **seulement** si la route existe dans l'inventaire et que son geste est porté (`<Geste>`).

Le front possède le texte (principe 5) : l'API ne rend aucune phrase.

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-f13-journal&a=a`, écrans « Le journal en phrases », « Panneau · avant → après », « Panneau · fait en consultant un compte », « Gestes sensibles », « Vide après filtre », « Lecture en échec », « Niveau Support : réservé », « Niveau Lecture : réservé » ; dans la coque de `?p=console-coque&a=c` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- Page dans `PageDeConsole`, H1 « Journal d'audit ». En tête : « Tout le journal · Gestes sensibles » et le compte (« 1 904 entrées sur 11 612 ») ; filtres Famille · Auteur · Objet (« agence, bien, personne… ») · Période (« 30 derniers jours ») ; « Effacer les filtres » quand un filtre est posé ; « Exporter… ».
- Liste groupée **par jour** (« Aujourd'hui, lundi 23 nov. », « Hier… ») ; une ligne de 40 px : heure, phrase (tronquée), mention « en consultation » (icône œil) le cas échéant, famille en pastille, chevron. Ligne choisie : liseré `primary`.
- **Panneau latéral** : la phrase entière ; Qui, Quand (date et heure complètes), Famille, Objet (lien filtré par geste) ; **Avant → après** (`AvantApres`) pour chaque `changes` ; « Fait en consultant le compte de <personne> » avec l'opérateur ; « Détail technique » replié (`properties` expurgé, événement).
- Téléphone : lisible — une ligne de 64 px par entrée (phrase sur deux lignes, heure et famille dessous) ; le panneau en feuille.
- Vocabulaire : « Journal d'audit » (jamais « Audit cross-tenant »), « Auteur », « Objet » (jamais « ID de l'auteur », « Sujet »), « en consultant le compte de » (jamais « impersonation » à l'écran). `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement ; `<title>` « Journal d'audit · Console Takussan ».

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Entrées, noms et comptes de la maquette | ceux de l'API | donnée |
| « d'où (adresse IP si gardée) » au panneau (texte de l'audit) | absent | donnée : non mesuré dans `properties` ; ne s'affiche que s'il y est, sous « Détail technique » |

## Contraintes strictes (métier)

- **Le geste avant le lien** : `viewer`/`support` ont l'état « Réservé » **sans** préréglage, ni export, ni filtres rendus (l'audit relève un bouton d'export montré à qui ne peut pas exporter), et sans aucune lecture.
- **Non-fuite** : `properties` reste expurgé (`PropertyRedactor`) ; `changes` est tiré de la version expurgée, jamais des propriétés brutes.
- **Une seule phrase pour une action** : l'accueil et le journal rendent le même texte pour la même activité.
- **Pas de régression** (« à garder », audit § 11) : préréglage « Tout le journal / Gestes sensibles » et sa phrase d'aide (TCK-601) ; filtres exacts par événement et par auteur (sous une autre forme, voir contrat) ; période Du / Au ; export CSV des filtres affichés par lien signé au seul demandeur (TCK-613), second facteur, « N lignes exportées », refus au-delà de 25 000 lignes dit en clair ; « N résultats » ; événements traduits (TCK-2336) ; pagination ; états chargement, vide, erreur.
- Retirer `CrossTenantAuditTable.tsx` de la liste d'exceptions de `briques/__tests__/gestes-des-ecritures.test.ts` (TCK-3037), et le passer par `<Geste>`.

## Delta à produire

- [x] API : `ActivityLabels`, `family`, `impersonator`, `changes`, `filter[family]`, `filter[impersonated]`, `subject_type` par clé stable ; tests.
- [x] `PhraseDAction` et les gabarits par événement de `lib/audit-events.ts`.
- [x] `CrossTenantAuditTable.tsx` remplacé : liste par jour, filtres, panneau, téléphone.
- [x] L'accueil : « Dernières actions de l'équipe » rendu par `PhraseDAction` (si TCK-3038 est fusionné : remplacer sa ligne ; sinon TCK-3038 l'importe).
- [x] Références gelées de `console-f13-journal` a=a et entrée dans `references/retenues.json`.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — API, jeu connu : l'activité « Pape Ndiaye débloque Awa Ndiaye » rend `causer: {name: "Pape Ndiaye"}`, `subject: {type: "user", label: "Awa Ndiaye"}`, `family: "accounts"` ; une activité écrite pendant une consultation rend `impersonator: {name: <opérateur>}` et `causer` = la personne consultée ; aucune valeur de `causer`/`subject` ne contient `App\\`.
- [x] AC2 — Le réglage « frais de retard » passé de 5 à 3 rend `changes: [{field: <clé>, before: 5, after: 3}]` ; un `properties` qui porte un jeton ou un mot de passe n'en laisse rien passer dans `changes` (expurgé). **Ablation** : tirer `changes` des propriétés brutes → rouge.
- [x] AC3 — 25 lignes de 6 types d'objets : le nombre de requêtes SQL de l'index ne dépend pas du nombre de lignes (25 et 50 lignes → même compte).
- [x] AC4 — Front : les trois phrases de la maquette (déblocage, réglage avant → après, consultation d'un compte) sont rendues mot pour mot sur le jeu correspondant ; « User # » et « App\\ » absents du DOM ; `causer: null` → « Le système ».
- [x] AC5 — **Même phrase** : une même activité rendue par `PhraseDAction` dans le journal et dans « Dernières actions de l'équipe » produit le même `textContent` (test commun aux deux pages).
- [x] AC6 — Filtres : Famille « Réglages » envoie `filter[family]=settings` ; choisir « Dakar Immo » dans Objet envoie `filter[subject_type]=agency&filter[subject_id]=<id>` ; choisir un compte non opérateur dans Auteur envoie son `filter[causer_id]` ; choisir « Compte débloqué » dans « Plus de filtres » envoie `filter[event]=<clé>` ; aucun champ de saisie libre de clé d'événement ni d'identifiant numérique.
- [x] AC7 — `viewer` et `support` sur `/super-admin/audit` : « Réservé » ; ni « Exporter », ni « Gestes sensibles », ni filtre dans le DOM ; zéro lecture de `admin/audit`.
- [x] AC8 — Non-régression : « Exporter… » envoie les filtres affichés et dit « N lignes exportées » ; 422 `activity_log.export_too_large` dit en clair « Plus de 25 000 lignes : resserrez les filtres ».

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3077.json` (modèle de TCK-2684) : les huit écrans de `console-f13-journal` a=a cités plus haut, persona (`super_admin`, `support`, `viewer`) et route, état reproduit, rôles des composants, zones identiques (coque), alias ; références **gelées par ce ticket**.
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, le panneau ouvert laisse la phrase lisible sur au moins 480 px ; à 1024 et 768, `scrollWidth − innerWidth = 0` ; à 360, la phrase passe sur deux lignes sans être coupée.

## Hors périmètre

- Les noms dans l'export CSV ; l'adresse IP d'une action (non mesurée).
- Le journal d'audit **d'agence** (`AuditLogController`, `/app`).
- La « ligne de vie » d'un incident (santé, alertes et journal réunis).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- API : `ActivityLabels` nomme `causer`/`subject` (bail = titre du bien, chargé d'avance : même nombre de requêtes à 25 et 50 lignes), `impersonator`, `family` (`AuditFamilies`, recensement de chaque `->event(...)` gardé par test), `changes` expurgés par `PropertyRedactor`. Filtres `family`, `impersonated`, `subject_type` par clé stable. Meta : `journal_total`, `events_by_family`. `description` quitte l'index ; l'export CSV est inchangé.
- Front : `PhraseDAction` (un gabarit par événement sous `superAdmin.journal.actions.*`, repli « <auteur> — <libellé> · <objet> »). `JournalDAudit` remplace `CrossTenantAuditTable` (supprimé avec son test). L'accueil (TCK-3038) rend « Dernières actions de l'équipe » par `PhraseDAction`.
- Mois du reversement : l'API le rend en donnée (« 2026-10 », comme TCK-3038) ; le front l'écrit (« octobre 2026 »).
- Écarts assumés : le réglage porte son nom du catalogue (« Pénalité de retard d'un bail neuf », et non « Frais de retard ») ; la période par défaut est « Toute la période » (et non 30 jours) ; le bail se nomme « Bail · <titre du bien> ».
- Ablations (rouge puis md5 restauré) : `changes` tirés des propriétés brutes (AC2) ; chargement d'avance du bail retiré (AC3) ; `radar_published` retiré du recensement ; filtre SQL `platform` ; garde de page `/super-admin/audit` (AC7).
- Tests : API `ActivityLabelsTest`, `CrossTenantAuditIndexTest`, `AuditFamiliesTest`, plus les tests existants ajustés (CrossTenantAudit, Export, AgencyAuditScope) ; front `JournalDAudit.test.tsx` (9) et `accueil.test.tsx`.
- Fidélité : références `console-f13-journal` a=a gelées (8 écrans × 3 appareils), fiche `TCK-3077.json`. AC-F2 à AC-F6 restent ouverts : seul l'écran 0 a été capturé au navigateur, et aucune comparaison nœud à nœud n'a été faite.

### Fidélité (passe du 2026-12-03)

Relevé `releve` + `compare` sur `console-f13-…` a=a, persona du ticket, `FIDELITE_BASE_MAQUETTES=http://localhost:3001` ; rapports dans `takussan-web/.fidelite/TCK-3077/` (`cote-a-cote.png`, `rapport.json` par écran × appareil).

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels |
|---|---|---|---|---|---|
| a-0 Le journal en phrases | telephone | 30 | 9 | 7 + 22 | 11.95 % |
| a-0 Le journal en phrases | bureau-1440 | 55 | 36 | 30 + 12 | 9.4 % |
| a-0 Le journal en phrases | bureau-1280 | 55 | 36 | 30 + 12 | 9.3 % |
| a-1 Panneau · avant → après | telephone | 31 | 10 | 5 + 37 | 11.55 % |
| a-1 Panneau · avant → après | bureau-1440 | 59 | 42 | 8 + 27 | 12.5 % |
| a-1 Panneau · avant → après | bureau-1280 | 59 | 42 | 8 + 27 | 13.2 % |
| a-2 Panneau · fait en consultant un compte | telephone | 31 | 10 | 5 + 40 | 12.93 % |
| a-2 Panneau · fait en consultant un compte | bureau-1440 | 59 | 40 | 8 + 31 | 12.97 % |
| a-2 Panneau · fait en consultant un compte | bureau-1280 | 59 | 40 | 8 + 31 | 13.49 % |
| a-3 Gestes sensibles | telephone | 31 | 9 | 6 + 18 | 12.43 % |
| a-3 Gestes sensibles | bureau-1440 | 59 | 32 | 21 + 10 | 9.56 % |
| a-3 Gestes sensibles | bureau-1280 | 59 | 32 | 21 + 10 | 9.83 % |
| a-4 Vide après filtre | telephone | 30 | 14 | 2 + 27 | 14.35 % |
| a-4 Vide après filtre | bureau-1440 | 56 | 30 | 7 + 31 | 8.18 % |
| a-4 Vide après filtre | bureau-1280 | 56 | 30 | 7 + 30 | 8.52 % |
| a-5 Lecture en échec | telephone | 31 | 7 | 1 + 23 | 10.91 % |
| a-5 Lecture en échec | bureau-1440 | 59 | 27 | 10 + 11 | 14.85 % |
| a-5 Lecture en échec | bureau-1280 | 59 | 27 | 10 + 11 | 14.25 % |
| a-6 Niveau Support : réservé | telephone | 30 | 4 | 2 + 7 | 0.62 % |
| a-6 Niveau Support : réservé | bureau-1440 | 45 | 8 | 2 + 8 | 1.35 % |
| a-6 Niveau Support : réservé | bureau-1280 | 45 | 8 | 2 + 8 | 1.52 % |
| a-7 Niveau Lecture : réservé | telephone | 25 | 5 | 2 + 8 | 0.62 % |
| a-7 Niveau Lecture : réservé | bureau-1440 | 35 | 10 | 2 + 8 | 1.34 % |
| a-7 Niveau Lecture : réservé | bureau-1280 | 35 | 10 | 2 + 8 | 1.51 % |

**Corrigé dans cette passe :**

- Libellé de la colonne : « Journal d’audit » avec l'apostrophe typographique (`nav.superAdmin.items.audit`, fr seul ; en inchangé, wo inchangé).

**Écarts acceptés :**

- Écrans 1 et 2 relevés sur deux entrées posées pour la passe (un changement de réglage 5 → 3, et une copie faite en consultation), retirées ensuite.
- Écran 4 « Vide après filtre » : aucune famille n'est vide sur la base de dev (sept familles essayées) — le relevé montre une liste, pas l'état vide.
- Écart de brique : `ui/Combobox` des filtres (44 px de haut, sans le préfixe « Auteur : »).
- Voile des dialogues et des feuilles (≈ 80 % de pixels sur les écrans à dialogue, rail et colonne ≈ 98 %) et bordure transparente de `Button` : primitives partagées avec `/app`, écart accepté ([ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) § 3).
- Écart de brique (passe des briques à part, non corrigé ici) : `Button` sm (28,8 px au lieu de 32, rayon 9 au lieu de 7,2), `Select`, `DataTable` (en-têtes graisse 700, 28,8 px, non capitales 11 px ; lignes 36 au lieu de 40), `StatusBadge` et pastilles (10,8 px), `PuceDeFiltre` (28,8 au lieu de 30) à la densité ×0,9 ; trait des icônes (1,5 au lieu de 2) ; `PageDeConsole` (`space-y-6`, fil d'Ariane, H1 du téléphone).
- Écart de coque : zone « colonne » à 0,52–0,55 % (> 0,5 %) — ordre avatar/nom au pied, icône du rail `settings` au lieu de `sliders-horizontal`, boîte active ; `SousNavigation` au téléphone (14 px au lieu de 15, 44 px au lieu de 48). D'où AC-F4 non coché.
- Encre translucide : aucune corrigée ici (TCK-658, accepté d'avance).
- Données : la base de dev n'est pas le jeu de la maquette (noms, comptes, dates) — les écarts de texte qui en viennent sont des absents « des deux côtés », pas des défauts.

**Critères :** AC-F5 coché (le tableau). AC-F6 coché : `balayer` 360/768/1024/1280 : débord 0, dépassement 0, aucune coupe ; le panneau mesure 480 px et la phrase y tient. AC-F2/F3 ouverts : les écarts de brique, et l'écran 4 n'est pas reproduit. AC-F4 ouvert : colonne 0,52 %, tête de page 4,5 à 7,8 % à 1280.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 58 conformes · 35 écarts · 9,36 % (avant : 55 · 36 · 9,4 %) ; a-0 téléphone 31 conformes · 8 écarts · 11,75 % (avant : 30 · 9 · 11,95 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevés du 2026-12-04, tous postérieurs au dernier changement de code de la page (un rapport plus ancien est refusé par le script de tableau), front `localhost:3001`, API `127.0.0.1:8002`. Les états que la base de dev ne montre pas sont obtenus par `--fixtures` (réponse de l'API réécrite dans le navigateur, rien en base, `meta.fixtures.appliquees` vérifié non vide sur chaque relevé) ou, pour les tâches en échec, par trois lignes `failed_jobs` AJOUTÉES sous le verrou `semis` puis retirées (« posés : 3 », « retirés : 3 »). Zones : « ≤ 0,5 partout » quand aucune zone ne dépasse 0,5 %.

Écran 1 : `--fixtures journal-avant-apres.json` (la première entrée porte un changement avant → après) ; écran 2 : `journal-consultation.json` (la première entrée faite en consultation) ; écran 4 : `journal-vide-filtre.json` (toute lecture filtrée rend une liste vide). La base de dev n'a aucune entrée de ce type. État atteint vérifié (`trouve: entree-4550`, `vide: Comptes`). Écrans 1, 2, 4 au téléphone : la référence montre la liste seule.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones |
|---|---|---|---|---|---|
| `console-f13-journal` a-0 · telephone | 31 | 8 | 7 · 20 | 12,21 | ≤ 0,5 partout |
| `console-f13-journal` a-0 · bureau-1440 | 60 | 33 | 28 · 8 | 7,89 | ≤ 0,5 partout |
| `console-f13-journal` a-0 · bureau-1280 | 60 | 33 | 28 · 8 | 8,25 | ≤ 0,5 partout |
| `console-f13-journal` a-1 · telephone | 31 | 8 | 7 · 20 | 12,21 | ≤ 0,5 partout |
| `console-f13-journal` a-1 · bureau-1440 | 60 | 40 | 9 · 16 | 7,8 | ≤ 0,5 partout |
| `console-f13-journal` a-1 · bureau-1280 | 60 | 40 | 9 · 16 | 7,61 | ≤ 0,5 partout |
| `console-f13-journal` a-2 · telephone | 31 | 8 | 7 · 20 | 12,21 | ≤ 0,5 partout |
| `console-f13-journal` a-2 · bureau-1440 | 60 | 39 | 8 · 17 | 7,89 | ≤ 0,5 partout |
| `console-f13-journal` a-2 · bureau-1280 | 60 | 39 | 8 · 17 | 7,91 | ≤ 0,5 partout |
| `console-f13-journal` a-3 · telephone | 31 | 9 | 6 · 17 | 12,49 | ≤ 0,5 partout |
| `console-f13-journal` a-3 · bureau-1440 | 61 | 30 | 21 · 8 | 8 | ≤ 0,5 partout |
| `console-f13-journal` a-3 · bureau-1280 | 61 | 30 | 21 · 8 | 8,06 | ≤ 0,5 partout |
| `console-f13-journal` a-4 · telephone | 31 | 8 | 7 · 20 | 12,21 | ≤ 0,5 partout |
| `console-f13-journal` a-4 · bureau-1440 | 60 | 27 | 6 · 9 | 2 | ≤ 0,5 partout |
| `console-f13-journal` a-4 · bureau-1280 | 60 | 27 | 6 · 9 | 2,31 | ≤ 0,5 partout |
| `console-f13-journal` a-5 · telephone | 31 | 7 | 1 · 22 | 10,6 | ≤ 0,5 partout |
| `console-f13-journal` a-5 · bureau-1440 | 62 | 24 | 10 · 9 | 15 | ≤ 0,5 partout |
| `console-f13-journal` a-5 · bureau-1280 | 61 | 25 | 10 · 9 | 14,4 | ≤ 0,5 partout |
| `console-f13-journal` a-6 · telephone | 27 | 9 | 0 · 5 | 3,34 | ≤ 0,5 partout |
| `console-f13-journal` a-6 · bureau-1440 | 47 | 7 | 1 · 5 | 1,35 | ≤ 0,5 partout |
| `console-f13-journal` a-6 · bureau-1280 | 47 | 7 | 1 · 5 | 1,52 | ≤ 0,5 partout |
| `console-f13-journal` a-7 · telephone | 23 | 9 | 0 · 5 | 3,31 | ≤ 0,5 partout |
| `console-f13-journal` a-7 · bureau-1440 | 37 | 9 | 1 · 5 | 1,34 | ≤ 0,5 partout |
| `console-f13-journal` a-7 · bureau-1280 | 37 | 9 | 1 · 5 | 1,51 | ≤ 0,5 partout |

Rapports : `takussan-web/.fidelite/TCK-3077/a-<écran>-<appareil>/`.

**Écarts acceptés, par catégorie :**

- **1 · donnée** : familles des entrées de dev (toutes « Plateforme » : pastilles « Comptes », « Argent », « Modération », « Radar », « Réglages », « Consultation d'un compte » et marque « en consultation » à l'œil absentes de la liste) ; « Pénalité de retard d'un bail neuf ».
- **2 · brique partagée** (signalée, non corrigée ici) : trait des icônes lucide 1,5/1,75 contre 2 (portée `/app` de `globals.css`) ; `Button` (marge 12,6 contre 10,8 px, interligne 18,6, bord transparent — ADR-0142) ; `ui/Combobox` (« Auteur : Tous », « Objet : agence, bien, personne… » à loupe rendus en champs de 44 px sans forme de puce) ; `LectureIndisponible` (lecture en échec : carte pointillée « … momentanément indisponible » contre carte pleine à pastille et « Réessayer » à icône `rotate-cw`).
- **4 · choix assumé** (Livraison) : période par défaut « Toute la période » au lieu de « 30 derniers jours » ; nom du réglage du catalogue ; l'événement exact sous « Plus de filtres » (AC6).
- **5 · appariement** : « Plateforme » (pastille de la ligne) apparié à la puce de famille de la maquette ; l'œil terre cuite du panneau (14,4 px, trait 1,75) apparié à l'œil de la liste (12,6 px, encre douce), l'œil du panneau étant rendu à l'identique.

**Défauts corrigés :** `journal/JournalDAudit.tsx` : lignes 36 → 40 px, colonne de l'heure, pastille de famille 22 px / 12 px sur 160 px, titre du jour 12 px, « Période : » en graisse 400, panneau ramené à 420 px (`xl:w-[26.25rem]!`, la maquette) ; dans le panneau, « Changement » et « Une entrée du journal ne se modifie ni ne se supprime. » 10,8 → 12 px, lignes « Qui / Quand / … » 12,6 → 13 px ; titre de l'état vide 14,4 → 16 px.

**Reste :**

- « Effacer les filtres » : dans la barre, bouton-lien de 32 px au lieu du lien texte ; dans l'état vide, bouton sans fond ni bord au lieu du bouton blanc bordé (`JournalDAudit.tsx`).

Les catégories ci-dessus nomment les écarts relevés, pas leur totalité : les rapports portent 867 lignes d'écart de page (positions comprises), d'où AC-F2 ouvert.

**Critères (clôture) :** AC-F2 ouvert ; AC-F3 coché ; AC-F4 coché. AC-F5 : ce tableau. `balayer` 360/768/1024/1280 du 2026-12-04 sur les pages touchées : débord 0, dépassement 0, aucune coupe.

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-0 · bureau-1440 : 33 → 33 écarts, 7,89 → 8,5 % ; a-0 · telephone : 8 → 8 écarts, 12,21 → 11,8 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Résorbés : trait des icônes, interlignes, marges de `Button`, forme de la recherche (`DebouncedSearchInput` : rayon 7,2, 13 px, loupe de 15 px ; sa hauteur reste 32,4 px contre 32, celle de la primitive `Input` — reste de brique, `components/ui/input.tsx`, `h-controle`). Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (f13-journal a-0) rail 0,0 %, colonne 0,06 %, tête de page (titre et sous-titre) 0,0 % ; téléphone (f13-journal a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,08 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3077-*`.
