---
id: TCK-3084
title: "Fiche d'agence : en-tête de décision (KYC, plan, contact de l'admin, menu « ⋯ »), bande « À décider », onglets rendus selon le niveau avec Aperçu pour tous, abonnement qui dit son effet avant d'agir, équipe en table, Argent et Historique (décisions 1a et 2a)"
status: done
phase: P1
family: front
estimate: L
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3070, TCK-3080, TCK-3082]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#2-agency"
    - "docs/models-spec.md#44-agencysubscription-"
tags: [front, console, super-admin, comptes, agences, abonnement, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le `super_admin` **comprend une agence avant de décider** : l'en-tête dit son KYC, son plan et qui appeler ; une bande dit ce qui attend Takussan et y mène ; changer son plan ou clore son abonnement dit d'abord ce qui va se passer. Le `support` répond à « qui travaille chez Dakar Immo ? » et ouvre la fiche d'une personne ; le `viewer` lit le plan d'une agence en deux gestes, sans onglet refusé ni écran vide ([audit 09](../../../qa/audit-ux-2026-11/09-console-comptes-et-agences.md#2-fiche-dagence--super-adminagenciesid), chantier **E** ; décisions **1a**, **2a**).

## Contrat de données

Lit, de **TCK-3080** : `GET admin/agencies/{id}` (`kyc`, `plan`, `pending_decisions`, `legal`, `primary_admin` avec `phone` pour `platform.users.view`), `…/health` (inchangé), `…/history`, `…/money` (`super_admin`), `…/team` (enrichi, `platform.users.view`), `…/properties`, `…/subscription`, `…/subscription/preview?plan_id=`, `…/kyc` (`platform.kyc.view`, frise seule). Écrit : `POST …/suspend` et `…/reinstate` (motif, inchangés), `POST …/subscription` (changer de plan), `PATCH …/subscription/overrides`, `POST …/subscription/cancel` (**avec `reason`**, TCK-3080) — ces trois sous second facteur par **TCK-3070** : chaque appel passe par `avecGardeDoubleFacteur` (`lib/double-facteur.ts`).

Relevé du 2026-12-03 (à re-mesurer) : `agencies/[id]/page.tsx` (22, page serveur), `components/admin/super/agency-detail.tsx` (640 : en-tête, `AgencyModerationActionsMenu`, `AgencyHealthStrip`, onglets KYC/Équipe/Biens/Transactions), `components/kyc/kyc-components.tsx` (`KycDossierTimeline`, `KycReviewPanel`), `components/billing/AdminAgencySubscriptionPanel.tsx` (219).

## Direction UX / Artistique

- Maquette : `/fr/playground/maquettes?p=console-f09-agence&a=a` — écrans « Super-admin · Aperçu », « Bande « À décider » (Keur Immo Mbour) », « Abonnement », « Dialogue « Changer de plan » », « Dialogue « Clore l'abonnement » », « Agence suspendue · menu « ⋯ » », « Niveau Lecture · Abonnement en consultation », « Niveau Support · Équipe », « Équipe sans agent », bureau et téléphone — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- **En-tête** : « ← Retour aux agences » (requête de la liste rendue), logo ou initiales, nom (H1), « Dakar · Pro · 3 % », pastille de statut, pastille KYC (« KYC vérifié jusqu'au 12 mars 2027 », « KYC soumis il y a 3 j », « KYC expiré le … »), « Profil public » ; ligne de contact **si `primary_admin` est servi** : « Admin : Moussa Diop · 77 214 24 58 · contact@dakarimmo.sn » (nom → fiche de la personne si `/users` est ouvert au niveau) ; raison sociale, RCCM, NINEA masqué avec « afficher » au `super_admin` seul. Agence suspendue : bandeau « Suspendue depuis le 10 nov. par Mariama Diallo » et le motif.
- **Menu « ⋯ »** (`super_admin`) : « Suspendre… » / « Lever la suspension… » (aide : « Ses 37 biens reviennent en ligne ; motif demandé. »), « Changer de plan… », « Clore l'abonnement… » (séparé, `destructive`). **Plus de bande sombre de modération, plus de « Vérifier » ni de « Dévérifier »** (1a).
- **Bande « À décider »** (une ligne par élément de `pending_decisions`) : « Le KYC attend depuis 3 jours » → « Examiner » (`/kyc?dossier=<id>`) ; « Passage en agence demandé il y a 2 j » → « Ouvrir la demande » ; « Le KYC expire dans 12 jours » → « Voir le dossier ». Absente quand la liste est vide.
- **Onglets** (`SousNavigation` locale ou onglets de page, `?onglet=` dans l'URL) : `super_admin` = Aperçu · KYC · Abonnement · Équipe (n) · Biens (n) · Argent · Historique ; `support` = Aperçu · Équipe · Biens · Historique ; `viewer` = Aperçu · Abonnement (consultation) · Biens · Historique. Défaut : **Aperçu** pour tous (2a).
  - **Aperçu** : santé en 6 chiffres (« Biens actifs », « En modération », « Transactions · 30 j », « Revenu · 30 j », « Dernier paiement », « Signalements · 30 j »), « Derniers événements » (5 lignes de `history`) + « Tout l'historique ».
  - **KYC** (`super_admin`) : la frise du dossier en lecture et **un seul bouton** « Examiner dans la file KYC » ; plus de `KycReviewPanel` ici (une seule forme de décision : TCK-3085).
  - **Abonnement** : résumé ; au `super_admin`, « Modifier les dérogations… », « Changer de plan… », « Clore l'abonnement… » ; au `viewer`, « Consultation seule : les changements d'abonnement reviennent aux super-administrateurs. »
  - **Changer de plan** : `RecapitulatifDuGeste` de TCK-3070 — « Aujourd'hui : Pro · 25 000 F CFA par mois · commission 3 % », choix du nouveau plan, `AvantApres` (prix, commission, quotas) lus dans `preview`, phrase d'effet qui dit `over_quota` (« 12 biens publiés dépassent le quota du plan Standard. »), verbe « Passer en Standard ».
  - **Clore** : `ConfirmActionDialog` (geste sur **un** objet : TCK-3070 réserve `phraseARetaper` aux gestes de masse) avec motif « Motif (gardé au journal) », phrase « CLORE », et le récapitulatif « Ce qui se passe à la clôture » — **les seules phrases que le code tient** (TCK-3080 § 4) : « Le plan Pro s'arrête aujourd'hui ; aucun renouvellement le 14 déc. », « Les baux en cours, les loyers et les reversements continuent. » ; puis second facteur.
  - **Équipe** (`platform.users.view`) : table Nom (→ fiche, `support` et `super_admin`) · Rôle traduit (« Admin », « Agent ») · Dernière connexion · Double authentification ; « 21 membres · 7 affichés » et « Voir les 21 dans Utilisateurs » ; vide : « Aucun agent pour l'instant · Ndèye Diagne invite son équipe depuis son espace… ».
  - **Biens** : 8 biens (titre, référence, statut, prix) ; « Voir tout » seulement si `/properties` est ouvert au niveau.
  - **Argent** (`super_admin`) : les valeurs de `money` ; liens vers Paiements, Reversements, Crédits (`/credits/<agence>`), Intégrations (`/integrations?agence=<id>`, adresse fournie par TCK-3076), chacun par l'inventaire.
  - **Historique** : la frise de `history`, paginée.
- **Téléphone** (lisible) : en-tête compact, bande « À décider » et son bouton, onglets en ruban, Aperçu en liste ; **aucune édition d'abonnement** au téléphone (les trois gestes ne sont pas rendus sous `md`).
- `<title>` « <nom de l'agence> · Console Takussan ». Vocabulaire : plus de « Agence cross-tenant », « 30J », « Portefeuille », « Dévérifier ». `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Clore : « Les 118 biens publiés repassent en brouillon : l'agence ne peut plus publier. » | absente | donnée : `AgencySubscriptionService::cancel` ne dépublie rien (TCK-3080 § 4) ; **tranché à la rédaction** : aucune phrase d'effet que le code ne tient pas |
| Changer de plan : « Ils restent en ligne jusqu'au 14 déc. ; l'agence choisit d'ici là les 40 qu'elle garde… » | « N biens publiés dépassent le quota du plan <plan>. » | donnée : aucun délai de grâce ni choix des biens n'existe ; seul `over_quota` est calculé |
| Onglet Abonnement absent pour le Support | suivi | la maquette l'écarte ; le plan reste lisible dans l'en-tête (« Dakar · Pro · 3 % ») — **tranché à la rédaction** |
| Ligne « Admin : Moussa Diop · 77 214 24 58 » montrée à la Lecture (sans lien) | absente pour la Lecture | donnée : `primary_admin` n'est pas servi au `viewer` (ADR-0047 § 1 : un `viewer` ne lit aucune donnée personnelle) |
| Pastille KYC détaillée pour la Lecture et le Support (« KYC soumis il y a 3 j ») | « KYC vérifié jusqu'au … », « Expire dans 12 j » ou « KYC non vérifié » | donnée : `kyc` réduit sous `platform.kyc.view` (TCK-3080) |
| Auteur des événements dans « Derniers événements » et « Historique » pour la Lecture et le Support (« Agence créée par Mariama Diallo ») | l'événement sans son auteur | donnée : `causer` réservé au `super_admin` (TCK-3080, même règle que TCK-3038) |
| Tuile « Signalements · 30 j » | « Plaintes ouvertes » (la tuile actuelle de `health`) | donnée : `health` ne sert pas de compte de signalements sur 30 jours ; **tranché à la rédaction** : pas de lecture neuve pour une tuile |
| Noms, montants, dates | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Le geste avant le lien**, pour les trois niveaux : un onglet que le niveau ne lit pas n'est **ni rendu ni requêté** ; aucun bouton d'écriture hors `super_admin` ; chaque lien sortant (fiche d'une personne, file KYC, demande de passage, Utilisateurs, Biens, Argent) passe par l'inventaire. Les gardes de TCK-3082 restent vraies.
- **Aucun geste d'argent sans dire son effet** : le `POST …/subscription` ne part qu'après le récapitulatif ; le `cancel` qu'après motif, phrase et récapitulatif ; un 403 `two_factor_step_up_required` ouvre la boîte de code puis rejoue **une** fois.
- **Non-fuite** : le contact de l'admin et le NINEA en clair ne sont rendus que s'ils sont servis ; le front ne les demande pas (`fields`) au niveau qui ne les lit pas.
- **Pas de régression** (inventaire de l'audit) : « Profil public » ; bandeau de suspension avec motif (ADR-0048) ; suspendre et lever avec phrase et motif (TCK-600) ; santé à 6 chiffres ; `?tab=` partageable (accepté et traduit vers `?onglet=`) ; dérogations modifiables **sans** clore (TCK-2222) ; « Voir tout » de l'équipe vers `/users?agency=…` ; panneaux montés à la demande ; squelettes par onglet ; « Impossible de charger cette agence » devenu l'état gris de `PageDeConsole` avec le retour. **Retirés par décision** : « Vérifier », « Dévérifier », la bande sombre, `KycReviewPanel` dans la fiche, l'onglet « Transactions » (ses chiffres sont dans l'Aperçu).
- `agency-detail.tsx`, `AdminAgencySubscriptionPanel.tsx` et `kyc-components.tsx` quittent la liste d'exceptions de la garde à cliquet de TCK-3037 si elles y figurent ; `AdminAgencySubscriptionPanel` retire sa ligne « en attente » de la garde de TCK-3070 s'il y en a une.

## Delta à produire

- [x] En-tête, menu « ⋯ », bande « À décider », onglets par niveau, Aperçu, KYC en lecture, Abonnement (récapitulatifs), Équipe en table, Biens, Argent, Historique.
- [x] `generateMetadata` au nom de l'agence (page serveur, garde de TCK-3037 en tête). — fait le 2026-12-03 : `agencies/[id]/page.tsx` passe la garde (`garderPageDeConsole`) PUIS lit `GET /api/admin/agencies/{id}` avec le jeton de l'opérateur → « Dakar Immo · Console Takussan » (`superAdmin.ficheAgence.metaTitle`) ; sans le geste, id invalide ou lecture en panne : le titre générique. La trace de donnée personnelle de cette lecture est dédoublonnée par l'API sur sa fenêtre (`PersonalDataAccessLogger::record`) : aucune consultation de plus. Le `<title>` client de `agency-detail.tsx` est retiré. Tests : `agency-detail.fiche.tck-3084.test.tsx` « le titre de la page » (3 cas, ordre garde → lecture, aucune lecture sans le geste, plus de `<title>` dans la fiche) ; ablation de la garde → rouge, md5 restauré.
- [x] Références gelées de `console-f09-agence` a=a et entrée dans `references/retenues.json`.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — **Onglets par niveau** : `viewer` lit exactement « Aperçu · Abonnement · Biens · Historique », arrive sur Aperçu, et **zéro** appel à `…/kyc`, `…/team`, `…/money`, `admin/plans` ; `support` lit « Aperçu · Équipe · Biens · Historique » ; `super_admin` les sept. Ablation : rendre les onglets sans filtre → le cas `viewer` rougit (compte d'appels).
- [x] AC2 — **1a** : aucun texte « Vérifier » ni « Dévérifier » dans la fiche, quel que soit le niveau ; l'onglet KYC n'a qu'« Examiner dans la file KYC » ; une agence au KYC soumis montre la bande « Le KYC attend depuis 3 jours » → `/super-admin/kyc?dossier=<id>`.
- [x] AC2b — `KycReviewPanel` n'est plus importé hors des tests (recherche dans `src/`) ; s'il n'a plus d'appelant, il est supprimé.
- [x] AC3 — `viewer` sur une agence au KYC soumis : pas de bande « À décider » (`pending_decisions` vide), pas de ligne de contact, pas de NINEA.
- [x] AC4 — **Changer de plan** Pro → Standard : le récapitulatif montre « 3 % → 5 % », « 100 → 40 biens » et « 12 biens publiés dépassent… » **avant** tout `POST` ; le `POST` part une fois au clic sur « Passer en Standard » ; sur 403 step-up, la boîte de code s'ouvre et le `POST` est rejoué une fois (deux appels au compte du double).
- [x] AC5 — **Clore** : bouton inactif tant que « CLORE » n'est pas retapé et que le motif a moins de 5 caractères ; le corps du `POST …/cancel` contient `reason` ; le dialogue ne contient ni « brouillon » ni « repassent ». Ablation : envoyer au premier clic → rouge.
- [x] AC6 — Équipe : « Admin » et « Agent » (jamais « agency_admin customer ») ; un nom mène à `/super-admin/users/<id>` pour `support` ; pas de lien pour un niveau sans `/users`.
- [x] AC7 — Téléphone (390) : aucun des trois gestes d'abonnement n'est rendu ; la bande « À décider » et son bouton sont visibles sans défilement sous l'en-tête.
- [x] AC8 — Non-régression : suspendre (phrase « SUSPENDRE » + motif) depuis « ⋯ » puis lever ; « Modifier les dérogations » sans clore ; `?tab=team` ancien lien ouvre Équipe.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3084.json` : les neuf écrans de l'approche a, persona et route, état reproduit, rôles des composants de données, zones identiques (coque), alias ; références **gelées par ce ticket**.
- [x] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, l'en-tête tient sur trois lignes au plus et la table d'équipe garde ses quatre colonnes ; à 1024 et 768, `scrollWidth − innerWidth = 0`. — Mesuré le 2026-12-04 : `/super-admin/agencies/1?onglet=equipe` à 1280, en-tête sur deux lignes (54 px), table d'équipe à quatre colonnes visibles (Nom, Rôle, Dernière connexion, Double authentification) ; à 1024 et 768, trois lignes et `scrollWidth − innerWidth = 0`.

## Hors périmètre

- `?dossier=<id>` est lu par la file KYC de TCK-3085 ; livré avant elle, la bande ouvre la file sans sélection (acceptable, aucun refus).

- Les contrats d'API (TCK-3080) ; le second facteur de l'abonnement (TCK-3070) ; la décision KYC (TCK-3085).
- Le portefeuille de crédits détaillé (TCK-3049) ; la fiche en colonne de résumé (approche B) ou en une page (approche C).
- L'onglet « Passage » dans la fiche (approche C des passages, écartée : 3b).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- Fiche réécrite (`agency-detail.tsx`, `agences/fiche/OngletsDeLaFiche.tsx`) : en-tête de décision, menu « ⋯ », bande « À décider », sept onglets filtrés par niveau (`?onglet=`, ancien `?tab=` traduit), Équipe en table, Argent, Historique ; `KycReviewPanel` supprimé (plus d'appelant).
- Abonnement (`AdminAgencySubscriptionPanel.tsx`) : trois gestes au bureau seulement ; « Changer de plan… » sur `RecapitulatifDuGeste` (slots `choix`, `confirmerInactif`) avec l'aperçu `…/subscription/preview` ; « Clore… » par `ConfirmActionDialog` (`reason.minLength`, `recapitulatif`). Ligne retirée de la liste « en attente » de `gestes-de-plateforme.test.ts`.
- API : `team` sous `fields[users]` rend `two_factor_enabled` (`AgencyDetailController`), test ajouté.
- Tests : `agency-detail.fiche.tck-3084.test.tsx` (18), `AdminAgencySubscriptionPanel.double-facteur.test.tsx` (AC4, AC5, dérogations ; absorbe `cloture-motivee.tck-3080` et `agency-detail.suspension`). Ablations rouges puis restaurées (md5) : onglets sans filtre, include `primaryAdmin` toujours, `minLength` ignoré, téléphone ignoré, `confirmerInactif` ignoré, `addSelect` API retiré.
- Écarts : ~~titre par `<title>` client (patron TCK-3086) et non `generateMetadata` (l'include dépend du niveau)~~ — fermé le 2026-12-03 : `generateMetadata` lit le nom côté serveur, après la garde ; santé = six chiffres servis par TCK-3080 (pas les tuiles « baux / impayés » de la maquette) ; auteur d'événement servi au seul super-admin ; pas d'auteur de suspension ; derniers événements = deux dernières pages de l'historique.
- Fidélité : fiche `TCK-3084.json` et entrée `retenues.json` écrites ; gel partiel (écrans 0 et 1) — le serveur de dev a cessé de compiler pendant le gel (module `moderation/FileDeModeration` d'un autre chantier absent) ; AC-F2…F6 non éprouvés.

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes (2026-12-03, clôture, 09b, briques, coque gelée) : voir l'historique git.

Relevés frais de tous les écrans de la fiche, après la dernière modification de la page : outil `scripts/fidelite/fidelite.mjs`, `releve` en série (`--attente 2500`), puis `compare` contre les références gelées. La fiche `TCK-3084.json` étend `TCK-3036.json`. Appareils : téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9). Front `localhost:3001`, API `:8002`. Les états absents de la base de dev sont semés dans des lignes NEUVES, sous le verrou `semis`, puis annulés : différence des tables après annulation limitée à `jobs` et `scheduled_task_runs` (le planificateur), plus les lignes `activity_log` « consultation de données personnelles » que la lecture d'une fiche écrit (comportement du produit, non semé). Les états vides passent par `--fixtures` (lecture BFF réécrite), les chargements par un perturbateur qui retient la lecture puis `resetQueries`. Rapports : `takussan-web/.fidelite/CLO3/TCK-3084/` (non versionné).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones (≤ 0,5 %) |
|---|---|---|---|---|---|
| agence a-0 · telephone | 7 | 10 | 4 · 17 | 15,71 | en-tête 0,01 |
| agence a-0 · 1440 | 75 | 26 | 5 · 15 | 3,79 | rail 0,09 · colonne 0,04 |
| agence a-0 · 1280 | 75 | 26 | 5 · 15 | 4,05 | rail 0,09 · colonne 0,04 |
| agence a-1 · telephone | 7 | 10 | 4 · 17 | 15,71 | en-tête 0,01 |
| agence a-1 · 1440 | 71 | 22 | 10 · 27 | 4,89 | rail 0,09 · colonne 0,04 |
| agence a-1 · 1280 | 71 | 22 | 10 · 27 | 5,12 | rail 0,09 · colonne 0,04 |
| agence a-2 · telephone | 7 | 10 | 4 · 17 | 15,71 | en-tête 0,01 |
| agence a-2 · 1440 | 71 | 37 | 1 · 12 | 7,4 | rail 0,09 · colonne 0,03 |
| agence a-2 · 1280 | 71 | 37 | 1 · 12 | 7,52 | rail 0,09 · colonne 0,03 |
| agence a-3 · telephone | 7 | 10 | 4 · 17 | 15,71 | en-tête 0,01 |
| agence a-3 · 1440 | 71 | 46 | 5 · 16 | 10,98 | rail 0,09 · colonne 0,03 |
| agence a-3 · 1280 | 71 | 46 | 5 · 16 | 11,65 | rail 0,09 · colonne 0,03 |
| agence a-4 · telephone | 7 | 10 | 4 · 17 | 15,71 | en-tête 0,01 |
| agence a-4 · 1440 | 71 | 43 | 1 · 16 | 19,64 | rail 0,09 · colonne 0,03 |
| agence a-4 · 1280 | 71 | 43 | 1 · 16 | 21,55 | rail 0,09 · colonne 0,03 |
| agence a-5 · telephone | 7 | 10 | 4 · 17 | 15,71 | en-tête 0,01 |
| agence a-5 · 1440 | 69 | 27 | 5 · 26 | 4,89 | rail 0,09 · colonne 0,04 |
| agence a-5 · 1280 | 69 | 27 | 5 · 26 | 5,23 | rail 0,09 · colonne 0,04 |
| agence a-6 · telephone | 7 | 10 | 4 · 17 | 15,71 | en-tête 0,01 |
| agence a-6 · 1440 | 47 | 15 | 2 · 9 | 2,41 | rail 0,09 · colonne 0 |
| agence a-6 · 1280 | 47 | 15 | 2 · 9 | 2,66 | rail 0,09 · colonne 0 |
| agence a-7 · telephone | 7 | 10 | 4 · 17 | 15,71 | en-tête 0,01 |
| agence a-7 · 1440 | 55 | 22 | 25 · 14 | 3,14 | rail 0,17 · colonne 0 |
| agence a-7 · 1280 | 55 | 22 | 25 · 14 | 3,45 | rail 0,17 · colonne 0 |
| agence a-8 · telephone | 7 | 10 | 4 · 17 | 15,71 | en-tête 0,01 |
| agence a-8 · 1440 | 71 | 29 | 5 · 16 | 7,24 | rail 0,09 · colonne 0,03 |
| agence a-8 · 1280 | 70 | 30 | 5 · 16 | 7,42 | rail 0,09 · colonne 0,03 |

États : a-0 sur Ndar Immo semée (KYC vérifié), a-1 sur Keur Immo Mbour semée (bande « À décider »), a-5 sur Ziguinchor Logis semée (suspendue, menu « ⋯ » ouvert) ; a-2 à a-4, a-6, a-7 sur Dakar Immo (agence 1), a-8 sur l'agence 4 (équipe sans agent). Dialogues a-3 et a-4 ouverts par perturbateur. Téléphone : la maquette dessine toujours l'aperçu de Dakar Immo (`TelApercu`) ; le téléphone est relevé une fois sur l'agence 1 et copié sur les neuf références. États mêlés, dits ici : au bureau a-0 est Ndar Immo, au téléphone Dakar Immo.

**Défauts corrigés** (`agences/fiche/OngletsDeLaFiche.tsx`) : interligne 1,5 (19,5 px sous 13 px) du bloc « Identité », des « Derniers événements » et de « Tout l'historique » (18,6 avant) ; les écarts d'interligne de l'aperçu ont disparu (a-0, a-1, a-5 re-relevés après la correction).

**Écarts acceptés propres à la page** :
- **1 · Donnée** : membres, événements (« Aucun événement pour l'instant. » sur l'agence semée), montants, plan (« Sans plan »), décalage de « Admin : » qui suit la longueur du plan.
- **4 · Choix assumé** (`## Livraison`, « Écarts ») : santé = six chiffres servis par TCK-3080, pas les tuiles « Biens publiés · Baux actifs · Impayés · Dernier reversement » ; d'où « Derniers événements » et « Identité » 38 px plus haut. Au téléphone, aucune édition d'abonnement : la maquette dessine toujours l'aperçu.
- **2 · Brique** : dialogues « Changer de plan » et « Clore l'abonnement » (a-3, a-4 : 11 à 22 % sous le voile de `ui/Dialog`).
- **5 · Appariement** : onglet « Abonnement » apparié à la tête de section ; entrées du menu « ⋯ » appariées à la largeur de la feuille.

**AC-F3** : tuiles de santé de la maquette (`## Livraison`, six chiffres de TCK-3080) ; « Agences » du fil (en-tête de détail, motif commun) ; libellés de lignes d'équipe dessinées sans pendant (donnée).

**AC-F4** : toutes les zones ≤ 0,5 % sur les 27 relevés (en-tête du téléphone 0,01 % ; rail ≤ 0,17 %, colonne ≤ 0,04 %).

AC-F1 et AC-F6 ne sont pas l'objet de cette clôture et restent tels quels.

**Écarts acceptés communs à la famille** (ADR-0142, « La coque gelée (2026-12-04) », cités et non rouverts) :
- **2 · Brique partagée** : `ui/Dialog` (voile, position — position résolue, lot fidélité 5 —, largeur ; rail, colonne et tête de page à 75-99 % sous le voile de tout dialogue, feuille ou visionneuse) ; filet transparent de `Button` (`bordure 0 → 1` ; résolu, lot fidélité 5) ; pastille d'état 22/12 ; `X` de fermeture 14,4 contre 18 px ; trait 2 contre 1,9 des icônes lucide ; `EmptyState` et `EtatDeLecture` (icône, largeur de la description ; `EmptyState` résolu, lot fidélité 5).
- **3 · Encre opaque** (TCK-658) : entrées de la colonne et icônes de la barre du téléphone `rgba(31,24,17,0.8)` → `rgb(76,70,65)`, et tout texte atténué de la maquette rendu en `text-encre-douce` / `text-muted-foreground`.
- **5 · Appariement de l'outil** : cellule `td` de 40 px de la maquette appariée à la pastille du produit (`hauteur 40 → 22`, `fond`, `rayon`, `marges`) ; libellés appariés à un homonyme d'une autre région (en-tête de colonne et libellé de dialogue, puce et ligne) ; écrans du téléphone sans `ligne …` déclarée côté maquette (`AM ligne …`).

**AC-F3 — absents, motif commun** : « Aller au contenu principal » (lien d'évitement `sr-only` du produit, absent des maquettes) et « Service dégradé » (pastille de la colonne quand le courrier de dev est en repli, état de l'environnement) sont absents de la maquette sur tous les écrans. Le fil « … » de la maquette contre « Retour aux … » du produit est l'en-tête de détail de la coque (ADR-0142, coque gelée). Tout autre absent est nommé ci-dessous avec sa catégorie.

#### AC-F1 — fiche complétée (clôture finale, 2026-12-04)

Re-comparaison des relevés de la clôture ci-dessus (inchangés : aucune page de ce ticket n'a changé depuis) contre la fiche complétée ; rapports et rideaux `takussan-web/.fidelite/F1F5/apres/TCK-3084/<écran>-<appareil>/rideau.html` (non versionné), l'avant dans `takussan-web/.fidelite/F1F5/avant/TCK-3084/`. Aucun écran manquant : la fiche couvre les 9 écrans de l'approche a du catalogue, × téléphone, 1440 et 1280, références gelées par ce ticket.

**Complété** :
- `persona` : `super-admin` n'est pas une persona de l'outil (`personas.json`) — les relevés de la clôture sont tous en `console-super-admin` ; la fiche le dit maintenant.
- **Écrans 6 et 7** : `persona_par_appareil` `{ telephone: console-super-admin }` et son motif — la maquette téléphone est l'aperçu du super-admin (`TelApercu`, `niveau="super"`), relevé à ce niveau (ADR-0142, amendement du 2026-12-04) ; le bureau garde `console-viewer` / `console-support`. Chaque écran porte aussi `motif_route` (le téléphone se relève sur `/super-admin/agencies/1`) et, pour a-0, a-1, a-5, a-8, son `etat` (agence semée nommée, jamais un id).
- **Rôles** : les deux rôles étaient des sélecteurs CSS que l'outil ne résout pas (`choisir` ne lit que `boiteDe`, `slot`, `zone`, `texte`) — ils sortaient « absent de la maquette » sur les 27 comparaisons. Réécrits : tuile de santé (la première, par son libellé de chaque côté) et table d'équipe (bureau).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels |
|---|---|---|---|---|
| a-0 · 1440 / 1280 | 75 | 29 | 6 · 14 | 3,79 / 4,05 |
| a-1 · 1440 / 1280 | 71 | 25 | 11 · 26 | 4,89 / 5,12 |
| a-2 · 1440 / 1280 | 71 | 37 | 1 · 12 | 7,4 / 7,52 |
| a-3 · 1440 / 1280 | 71 | 46 | 5 · 16 | 10,98 / 11,65 |
| a-4 · 1440 / 1280 | 71 | 43 | 1 · 16 | 19,64 / 21,55 |
| a-5 · 1440 / 1280 | 69 | 30 | 6 · 25 | 4,89 / 5,23 |
| a-6 · 1440 / 1280 | 47 | 15 | 2 · 9 | 2,41 / 2,66 |
| a-7 · 1440 / 1280 | 55 | 23 | 25 · 13 | 3,14 / 3,45 |
| a-8 · 1440 · 1280 | 71 · 70 | 30 · 31 | 5 · 15 | 7,24 / 7,42 |
| a-0 à a-8 · téléphone | 9 | 11 | 5 · 15 | 15,71 |

Zones inchangées. **Lignes neuves, classées** : tuile 91 → 72 px et sa sous-ligne (« sur 214 · quota… », « 37 hors ligne… ») absente : six chiffres servis par TCK-3080 sans sous-ligne (4, `## Livraison`) ; chiffre 21 → 22 px et libellé 18 → 17,1 d'interligne (même tuile, 4) ; tuile du téléphone 94 px plus bas (en-tête plus haut d'une ligne, données de l'agence, 1) ; table d'équipe 318 → 438 et 78 → 118 px (10 membres affichés contre 7, et une ligne de plus sur l'agence 4 : 1) ; rôle introuvable des deux côtés (tuile hors Aperçu, table hors Équipe : 5, outil). AC-F2, F3, F4 restent cochés.
