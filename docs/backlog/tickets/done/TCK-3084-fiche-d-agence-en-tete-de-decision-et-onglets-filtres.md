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

- [ ] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3084.json` : les neuf écrans de l'approche a, persona et route, état reproduit, rôles des composants de données, zones identiques (coque), alias ; références **gelées par ce ticket**.
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1280, l'en-tête tient sur trois lignes au plus et la table d'équipe garde ses quatre colonnes ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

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

### Fidélité (passe du 2026-12-03)

Dernier relevé, après la dernière modification, contre les références gelées (`FIDELITE_BASE_MAQUETTES=http://localhost:3001`), téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9).

| écran · appareil | conformes | écarts | absents | % pixels |
|---|---|---|---|---|
| console-f09-agence a-0 · telephone | 0 | 10 | 42 | 19.29 % |
| console-f09-agence a-0 · bureau-1440 | 33 | 28 | 24 | 8.82 % |
| console-f09-agence a-0 · bureau-1280 | 33 | 28 | 24 | 8.97 % |
| console-f09-agence a-1 · telephone | 0 | 10 | 42 | 19.29 % |
| console-f09-agence a-1 · bureau-1440 | 33 | 21 | 35 | 5.65 % |
| console-f09-agence a-1 · bureau-1280 | 33 | 21 | 35 | 5.95 % |
| console-f09-agence a-2 · telephone | 0 | 10 | 42 | 18.52 % |
| console-f09-agence a-2 · bureau-1440 | 33 | 35 | 14 | 7.41 % |
| console-f09-agence a-2 · bureau-1280 | 33 | 35 | 14 | 7.52 % |
| console-f09-agence a-3 · telephone | 0 | 10 | 42 | 18.52 % |
| console-f09-agence a-3 · bureau-1440 | 33 | 44 | 29 | 76.98 % |
| console-f09-agence a-3 · bureau-1280 | 33 | 44 | 29 | 74.41 % |
| console-f09-agence a-4 · telephone | 0 | 10 | 42 | 18.52 % |
| console-f09-agence a-4 · bureau-1440 | 33 | 41 | 19 | 90.83 % |
| console-f09-agence a-4 · bureau-1280 | 33 | 41 | 19 | 90 % |
| console-f09-agence a-6 · telephone | 0 | 8 | 42 | 12.57 % |
| console-f09-agence a-6 · bureau-1440 | 23 | 18 | 12 | 2.43 % |
| console-f09-agence a-6 · bureau-1280 | 23 | 18 | 12 | 2.68 % |
| console-f09-agence a-7 · telephone | 0 | 9 | 41 | 14.25 % |
| console-f09-agence a-7 · bureau-1440 | 27 | 23 | 40 | 3.13 % |
| console-f09-agence a-7 · bureau-1280 | 27 | 23 | 40 | 3.44 % |
| console-f09-agence a-8 · telephone | 0 | 11 | 39 | 24.96 % |
| console-f09-agence a-8 · bureau-1440 | 33 | 27 | 22 | 7.22 % |
| console-f09-agence a-8 · bureau-1280 | 32 | 28 | 22 | 7.4 % |

**Corrections de cette passe** : en-tête de fiche (retour 13 px, ville 15 px, « Profil public » et « ⋯ » à 32 px) ; onglets 14 px avec compte en pastille, pleine sur l'onglet actif ; bande « À décider » (étiquette 11 px, action 32 px) ; boîtes d'aperçu (tête 48 px, chiffre 22 px, liens 13 px) ; table de l'équipe au gabarit de la maquette (tête 36 px en capitales, lignes 40 px) ; onglet Abonnement : récapitulatif « Abonnement » (plan, prix, commission, quota, renouvellement, depuis) et boîte « Dérogations » côte à côte, gestes au pied — tests ajoutés.

**Écarts acceptés ou restants** :
- **écart non résolu — téléphone** : la maquette téléphone pose une carte d'identité compacte (monogramme, « Dakar · Pro · 3 % », pastilles) puis une carte « Admin » ; le produit empile l'en-tête du bureau (nom sur deux lignes, plan et admin en texte) — 0 conforme sur les écrans téléphone. Refonte de l'en-tête téléphone à faire, hors de cette passe ;
- écrans 1 à 4 au téléphone : les perturbations (dialogues) n'ont pas ouvert de feuille au téléphone, le relevé est celui de l'écran 0 — non probant ;
- libellé du retour « Retour aux agences » (maquette : « Agences ») ; étiquette « À décider » en encre `foreground` plutôt que blanche (contraste) ; libellé de chiffre 12 px rendu en 11 px (pas de jeton 12 px) ;
- dialogue « Changer de plan » sans champ motif ; tuiles d'aperçu (fiche) ;
- données de dev : Dakar Immo a son KYC « soumis », la bande « À décider » s'affiche ; écran 5 (agence suspendue) non relevé — aucune agence suspendue en base, aucune donnée ajoutée.

**Écarts de brique signalés** (même écart sur toutes les pages de la famille ; non corrigés ici — coque et briques sont à la passe de la famille 8) :
- `PageDeConsole` : `space-y-6` (21,6 px) entre l'en-tête et le contenu, contre `pt-5` (18 px) des maquettes ; au téléphone, l'en-tête de page (titre, sous-titre, actions) est rendu alors que les maquettes téléphone n'ont que la barre du haut.
- `Button` `sm` / `default` dans la console : 28,8 px, rayon 9 px, filet, 12,6 px, contre `BoutonConsole` (32 px, rayon 7,2 px, 13 px). Les pages de la famille le surchargent au cas par cas (`h-[2rem] px-3 text-ui`) là où cette passe l'a touché.
- `PuceDeFiltre` taille `sm` : 28,8 px contre 30 px.
- `DataTable` : cellules en `text-sm` (12,6 px) contre 13 px ; en-têtes 10,8 px, graisse 500, sans capitales ni interlettrage, contre 11 px, 600, capitales, 0,05 em (déjà motivé par TCK-2688 pour la casse).
- `StatusBadge` : 10,8 px et 21,6 px de haut contre la pastille de 12 px et 22 px.
- Icônes lucide : trait 1,5 partout contre 2 dans les maquettes.
- `Dialog` / `RecapitulatifDuGeste` : boîte centrée verticalement sur un voile flouté, contre la boîte posée à 64 px du haut sur un voile sans flou — d'où 79 à 91 % de pixels différents sur tout écran de dialogue (la boîte elle-même se compare par ses ancres).
- Barre d'onglets du téléphone (coque) : entrées et onglet actif différents de la maquette de la page (« Menu » actif au lieu de l'entrée de la famille).

Rapports (rideau, côte-à-côte, différence) : `takussan-web/.fidelite/TCK-3084/<page>/a-<écran>-<appareil>/` (non versionné).

AC-F2 et AC-F3 restent ouverts : les écarts de brique ci-dessus ne se corrigent pas dans la page, et les « absents » viennent pour l'essentiel des données de dev. AC-F4 ouvert : zone hors seuil ou non déclarée (voir ci-dessus). AC-F5 : le tableau ci-dessus.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 34 conformes · 27 écarts · 8,81 % (avant : 33 · 28 · 8,82 %) ; a-0 téléphone 0 conformes · 10 écarts · 19,42 % (avant : 0 · 10 · 19,29 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

**Écart de page fermé (2026-12-03, passe des quatre écarts)** — téléphone : la fiche pose la **carte d'identité compacte** de la maquette (`TelApercu`) au lieu de l'en-tête du bureau, par `useMatchesMaxWidth(767)` (un seul en-tête monté) : monogramme de 44 px, « Ville · Plan · commission », pastilles d'état et de KYC, « Profil public » (icône) et « ⋯ » ; puis la carte « Admin » (nom, téléphone, e-mail ; clé `superAdmin.ficheAgence.entete.adminCarte`, fr/en/wo). Le nom et la flèche de retour sont ceux de la **barre de la coque**, que la page DÉCLARE (`DeclarerEnTete`, forme `detail`, titre = nom de l'agence, repli = la liste quittée avec sa requête) ; ni « Retour aux agences » ni `h1` dans la page au téléphone. Mêmes gardes que le bureau : carte « Admin » seulement si `primary_admin` est servi, nom en lien seulement si la fiche de la personne est ouverte au niveau. Tests : `agency-detail.fiche.tck-3084.test.tsx` (carte, ligne, pastilles, profil public, déclaration, ni `h1` ni retour dans la page, carte « Admin » ; viewer sans carte) ; ablations rouges puis restaurées (md5) : carte « Admin » rendue sans `primary_admin`, lien de l'admin retiré. Relevé : a-0 téléphone · 1 conforme · 11 écarts · 24 absents · 18,23 % (avant : 0 · 10 · 42 · 19,42 %) ; barre du haut identique à la maquette (« ← Dakar Immo »). Écarts acceptés :
- **« Profil public »** : absent de la maquette, gardé en icône à côté de « ⋯ » — seule sortie vers la vitrine de l'agence au téléphone ;
- la ligne n'a ni l'échéance d'essai ni la date de renouvellement (la maquette non plus) : elles restent au bureau et dans l'onglet Abonnement ;
- **bande « À décider »** sous les cartes : donnée de dev (KYC « soumis ») ; la maquette téléphone montre une agence au KYC vérifié ; « Dakar · » absent : l'agence 1 n'a pas de ville en base ; teinte du monogramme celle de l'en-tête du bureau ;
- tuiles et « Derniers événements » de l'onglet Aperçu : contenu de l'onglet, hors de cet écart ;
- **écrans 1 à 4 au téléphone — non fait, à trancher** : la maquette rend `TelApercu` pour chacun (`mobile: TelApercu`, dialogues compris) et AC7 interdit tout geste d'abonnement sous `md` (`useGestesDAbonnementRendus`) ; le même relevé donne donc les mêmes chiffres contre a-0 à a-4, et aucun dialogue d'abonnement ne s'ouvre au téléphone, par décision. Le seul dialogue qui s'ouvre au téléphone est « ⋯ » → Suspendre / Lever la suspension (`ConfirmActionDialog`, centré, brique partagée) : c'est lui qu'une feuille du bas viserait.
Rapports : `takussan-web/.fidelite/TCK-3084/ecarts4/`.

**Décision de la session (2026-12-03, déléguée)** — les écrans 1 à 4 du téléphone répètent la vue d’ensemble : les gestes d’abonnement sont réservés au bureau (AC7), aucun de leurs dialogues ne s’ouvre au téléphone, par conception. « Suspendre / Lever la suspension », seul dialogue du téléphone, reste le dialogue partagé avec `/app` (ADR-0142 § 3) : écart accepté.

### Fidélité (clôture du 2026-12-04)

Relevés frais après la dernière modification de la page (outil `scripts/fidelite/fidelite.mjs`, fiche `TCK-3084.json` qui étend `TCK-3036.json`), téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9), contre les références gelées. Les écrans non listés ne sont pas reproductibles (motif plus bas).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones (≤ 0,5 %) |
|---|---|---|---|---|---|
| agence a-0 · telephone | 4 | 13 | 4 · 21 | 17,98 | en-tête 0,01 |
| agence a-0 · 1440 | 71 | 30 | 5 · 18 | 8,89 | rail 0,09 · colonne 0,03 |
| agence a-0 · 1280 | 71 | 30 | 5 · 18 | 9,04 | rail 0,09 · colonne 0,03 |
| agence a-1 · telephone | 4 | 13 | 4 · 21 | 17,98 | en-tête 0,01 |
| agence a-1 · 1440 | 71 | 23 | 9 · 25 | 5,7 | rail 0,09 · colonne 0,03 |
| agence a-1 · 1280 | 71 | 23 | 9 · 25 | 6,01 | rail 0,09 · colonne 0,03 |
| agence a-2 · telephone | 4 | 12 | 5 · 22 | 16,6 | en-tête 0,01 |
| agence a-2 · 1440 | 71 | 37 | 1 · 12 | 7,4 | rail 0,09 · colonne 0,03 |
| agence a-2 · 1280 | 71 | 37 | 1 · 12 | 7,52 | rail 0,09 · colonne 0,03 |
| agence a-3 · telephone | 4 | 12 | 5 · 22 | 16,6 | en-tête 0,01 |
| agence a-3 · 1440 | 71 | 46 | 5 · 16 | 76,96 | rail 97,89 · colonne 98,49 |
| agence a-3 · 1280 | 71 | 46 | 5 · 16 | 74,4 | rail 97,89 · colonne 98,49 |
| agence a-4 · telephone | 4 | 12 | 5 · 22 | 16,6 | en-tête 0,01 |
| agence a-4 · 1440 | 71 | 43 | 1 · 16 | 90,65 | rail 97,89 · colonne 98,49 |
| agence a-4 · 1280 | 71 | 43 | 1 · 16 | 89,82 | rail 97,89 · colonne 98,49 |
| agence a-5 · telephone | 4 | 10 | 7 · 29 | 20,14 | en-tête 5,87 |
| agence a-5 · 1440 | 69 | 27 | 5 · 26 | 4,98 | rail 0,09 · colonne 0,04 |
| agence a-5 · 1280 | 69 | 27 | 5 · 26 | 5,34 | rail 0,09 · colonne 0,04 |
| agence a-6 · telephone | 4 | 9 | 8 · 21 | 10,28 | en-tête 0,01 |
| agence a-6 · 1440 | 47 | 15 | 2 · 9 | 2,41 | rail 0,09 · colonne 0 |
| agence a-6 · 1280 | 47 | 15 | 2 · 9 | 2,66 | rail 0,09 · colonne 0 |
| agence a-7 · telephone | 4 | 10 | 7 · 22 | 12,67 | en-tête 0,01 |
| agence a-7 · 1440 | 55 | 22 | 25 · 14 | 3,14 | rail 0,17 · colonne 0 |
| agence a-7 · 1280 | 55 | 22 | 25 · 14 | 3,45 | rail 0,17 · colonne 0 |
| agence a-8 · telephone | 4 | 12 | 5 · 19 | 23,53 | en-tête 5,61 |
| agence a-8 · 1440 | 71 | 29 | 5 · 16 | 7,24 | rail 0,09 · colonne 0,03 |
| agence a-8 · 1280 | 70 | 30 | 5 · 16 | 7,42 | rail 0,09 · colonne 0,03 |

**État semé** (même fenêtre de semis que TCK-3083) : écran 5 relevé sur l'agence suspendue « Ziguinchor Logis » (`/super-admin/agencies/<id>`, menu « ⋯ » ouvert par perturbateur). Les autres écrans portent sur Dakar Immo (1) et Thiès Properties (4).

**Défauts corrigés** (`agency-detail.tsx`, `agences/fiche/OngletsDeLaFiche.tsx`, `billing/AdminAgencySubscriptionPanel.tsx`) : trait 2 des icônes (retour, liens externes, flèches, `MoreHorizontal`) ; titres de boîte à 15 px `leading-normal` (21,4 → 22,5 px) ; libellés des chiffres et des `dt` à 12 px (`text-detail`) ; état vide de l'équipe (15 px, aide 13 px) ; récapitulatif de clôture à 14 px `leading-relaxed` ; `text-xs` → `text-detail`.

**Écarts acceptés propres à la page** :
- **1 · Donnée** : santé (six chiffres servis), membres, événements, montants.
- **4 · Choix assumé** (`## Livraison`, « Écarts ») : santé = six chiffres de TCK-3080, pas les tuiles « baux / impayés ». Téléphone : la maquette téléphone dessine toujours `TelApercu`, quel que soit l'onglet (décision du 2026-12-03 au ticket : aucune édition d'abonnement au téléphone).
- **5 · Appariement** : l'onglet « Abonnement » apparié à la tête de section de 48 px ; les entrées du menu « ⋯ » appariées à la largeur de la feuille.

**Ce qui reste** :
- Téléphone, tous les écrans (4 conformes, 10 à 24 % de pixels) : la maquette pose une carte d'identité compacte (monogramme, « Dakar · Pro · 3 % », pastilles) puis une carte « Admin », et « Derniers événements » en libellé capitales 12 px au-dessus d'une carte liste. Le produit empile l'en-tête du bureau et une `Boite` à titre 15 px. Refonte téléphone de `agency-detail.tsx` (en-tête) et `OngletsDeLaFiche.tsx` (`Apercu`) non faite.
- Écrans 3 et 4 (dialogues « Changer de plan », « Clore ») : 75 à 91 %, voile de `ui/Dialog` (catégorie 2).
- Zone « en-tête du téléphone » à 5,61 % (écran 8) et 5,87 % (écran 5) : écart de coque, signalé, non masqué.
- Interlignes à 13 px : 18,6 contre 19,5 px (jeton `text-ui`, `lib/jetons-de-l-app.ts`) — écart de jeton, signalé.

**Écarts acceptés, par catégorie (BRIEF-CLOTURE)** — communs à la famille 9 :
- **2 · Brique partagée** : `ui/Dialog` (voile, position, largeur ; rail et colonne à 97-99 % sous le voile de tout écran de dialogue ou de menu en feuille) ; filet transparent de `Button` (ADR-0142 §3 : `bordure 0 → 1` sur tous les boutons) ; pastille d'état 22/12 (ADR-0142, amendement) contre les pastilles de la maquette ; `X` de fermeture du dialogue 14,4 contre 18 px.
- **3 · Encre opaque** (TCK-658) : entrées de la colonne `rgba(31,24,17,0.8)` → `rgb(76,70,65)`, et tout texte atténué de la maquette rendu en `text-encre-douce` / `text-muted-foreground`.
- **5 · Appariement de l'outil** : la cellule de table de la maquette (`td`, 40 px, sans fond) appariée à la pastille du produit (`hauteur 40 → 22`, `fond`, `rayon`, `marges`) ; les libellés de menu appariés à la largeur de la feuille (`largeur 269,2 → ~110 px`).

**Écarts de brique signalés, non corrigés ici** (fichiers interdits sans accord) :
- `PageDeConsole` : au téléphone, la tête de page (titre, sous-titre, actions) est rendue alors que la maquette n'a que la barre du haut. D'où un décalage d'environ 99 px de tout le contenu, et la quasi-totalité des écarts et absents au téléphone.
- `DebouncedSearchInput` : loupe 18 px trait 1,5 contre 15 px trait 1,75.
- `DataTable` : en-têtes 23,7 px de haut contre 36 px.
- `PuceDeFiltre` : 28,8 contre 30 px, interligne 18,6 contre 19,5 px.
- `ui/DropdownMenu` : entrées 12,6 contre 13 px, interligne 18 contre 19,5 px.
- `EmptyState` : description repliée sur deux lignes, sur une largeur différente.
- En-tête de détail : « Retour aux … » contre le fil « … » de la maquette (coque).

Rapports : `takussan-web/.fidelite/CLO09/TCK-3084/` (non versionné).

AC-F2 et AC-F3 restent ouverts : refonte téléphone non faite, absents du téléphone sans alias. AC-F4 ouvert : « en-tête du téléphone » à 5,61 et 5,87 % (écrans 8 et 5), zone de coque signalée.

#### Passe 09b (2026-12-04) — refonte du téléphone d'après `console-f09-agence`

**Décision de la session** : on refait au téléphone toute la page sous l'en-tête de détail, qui était déjà déclaré. Ce qui change :
- Les chiffres de santé sont rendus à la taille de la maquette au téléphone : carte `px-3 py-2.5`, valeur `text-titre-court`, libellé en graisse normale.
- L'aperçu montre « Derniers événements » : un intitulé en capitales `text-detail`, une carte `rounded-xl` et trois lignes empilées (titre `text-onglet`, puis la ligne date · détail en `text-ui`). La boîte du bureau, avec « Tout l'historique », est masquée au téléphone.
- La pastille KYC prend sa forme courte au téléphone (« KYC vérifié · {date} », clé `superAdmin.ficheAgence.kyc.pastille.verifieCourt`, `wo` = texte français). La forme longue passait sur deux lignes (+28 px).

Les relevés a-0 et a-1 sont faits sur une agence semée : Ndar Immo, active, KYC vérifié, avec son admin Moussa Diop. a-5 est relevé sur Ziguinchor Logis, suspendue. Les semis ont été annulés, sans différence persistante entre les tables.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones (≤ 0,5 %) |
|---|---|---|---|---|---|
| agence a-0 · telephone | 6 | 11 | 4 · 24 | 10,9 | en-tête 4,33 |
| agence a-0 · 1440 | 75 | 26 | 5 · 15 | 3,77 | rail 0,09 · colonne 0,03 |
| agence a-0 · 1280 | 75 | 26 | 5 · 15 | 4,03 | rail 0,09 · colonne 0,03 |
| agence a-1 · telephone | 6 | 11 | 4 · 24 | 10,9 | en-tête 4,33 |
| agence a-1 · 1440 | 71 | 21 | 11 · 24 | 7,29 | rail 0,09 · colonne 0,03 |
| agence a-1 · 1280 | 71 | 21 | 11 · 24 | 7,33 | rail 0,09 · colonne 0,03 |
| agence a-2 · telephone | 7 | 9 | 5 · 22 | 14,54 | en-tête 0,01 |
| agence a-5 · telephone | 4 | 10 | 7 · 29 | 19,48 | en-tête 5,87 |
| agence a-6 · telephone | 6 | 7 | 8 · 21 | 9,64 | en-tête 0,01 |
| agence a-7 · telephone | 7 | 7 | 7 · 22 | 10,75 | en-tête 0,01 |
| agence a-8 · telephone | 7 | 9 | 5 · 19 | 21,47 | en-tête 5,61 |

**Écarts acceptés** :
- (2) Brique. La coque ignore les `actions` déclarées, donc « Profil public » et « ⋯ » restent dans la page. L'« en-tête du téléphone » à 4,33 % (a-0, a-1), 5,61 % (a-8) et 5,87 % (a-5) vient de là, dans la zone de la coque : c'est signalé, pas corrigé ici.
- (4) Choix déjà assumé. La boîte « Identité » et la santé à six chiffres.
- (1) Données. Pour les onglets et les tuiles, le décalage tient au nombre de membres, de biens et d'événements de dev.

**AC-F** : inchangés. AC-F2 et AC-F3 restent ouverts : les absents du téléphone n'ont pas d'alias. AC-F4 reste ouvert : l'en-tête est encore entre 4,33 et 5,87 % (coque).

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-0 · bureau-1440 : 28 → 30 écarts, 8,82 → 8,89 % ; a-0 · telephone : 10 → 10 écarts, 19,29 → 15,82 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Résorbés : trait des icônes, interlignes, rayons et hauteurs des contrôles. Apparus : couleur du texte de la colonne de la coque (`rgb(76,70,65)` contre `rgba(31,24,17,0.8)`), **encre opaque, catégorie 3**. TCK-3084 (actions déclarées du téléphone) : `EnTeteDeConsole` rend désormais derrière « ⋯ » les `actions` qu'un détail déclare, suivies de « Menu de la console » — aucune perdue ; `agency-detail.tsx` ne déclare pas encore « Profil public » dans `DeclarerEnTete actions` (reste de page, la fiche est hors du périmètre de cette passe). Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (f09-agence a-0) rail 0,09 %, colonne 0,03 % ; téléphone (f09-agence a-0) en-tête du téléphone 0,01 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3084-*`. Au téléphone, les gestes de la fiche et « Profil public » sont maintenant déclarés à la barre de la coque (« ⋯ », puis « Menu de la console »), et la carte n'en porte plus aucun, comme dans la maquette `TelApercu`. La page porte un `<h1>` lu mais non affiché.
