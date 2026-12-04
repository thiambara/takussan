---
id: TCK-3083
title: "Agences : une table de pilotage de 40 px (KYC et échéance, plan, biens, membres, revenu 30 j, activité, statut), jetons de file dans l'adresse, une seule action contextuelle par ligne — plus de « Vérifier » ni de « Dévérifier » (décision 1a)"
status: done
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3080]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#2-agency"
tags: [front, console, super-admin, comptes, agences, kyc, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le `super_admin` voit **d'un coup d'œil** quelle agence attend Takussan (KYC soumis, passage en cours, essai qui finit) et l'ouvre au bon endroit ; le `viewer` suit le parc (combien, lesquelles vérifiées, ce qu'elles pèsent) sans un seul bouton qu'il ne peut pas suivre. La liste n'invite plus au geste le plus grave : suspendre se fait dans la fiche ([audit 09](../../../qa/audit-ux-2026-11/09-console-comptes-et-agences.md#1-agences--super-adminagencies), chantier **A** ; décision **1a**).

## Contrat de données

Lit `GET /api/admin/agencies` enrichi par **TCK-3080** § 2 (`kyc`, `plan`, `pending_upgrade` au seul `super_admin`, `revenue_30d`, `city`, filtres `kyc`/`upgrade`/`plan`/`trial_ending`, tri `attention`, `meta.counts`) ; sparse fieldsets (`fields[agencies]=…`, `docs/spatie-query-builder.md`). Crée une agence par `POST /api/admin/agencies` (inchangé).

Relevé du 2026-12-03 (à re-mesurer) : `app/(super-admin)/super-admin/agencies/page.tsx` (275 lignes, recherche, dates, tri et page **hors de l'URL**, `:93-98`), `components/admin/super/AgencyModerationCard.tsx` (223), `agency-moderation.ts` (transitions `verify`/`unverify`/`suspend`/`reinstate`), `AgencyOnboardingDialog.tsx`, `retour-de-liste.ts`.

## Direction UX / Artistique

- Maquette : `/fr/playground/maquettes?p=console-f09-agences&a=a` — écrans « Super-admin », « Niveau Lecture : sans « Nouvelle agence » », « Vide après filtre », « Chargement », « Lecture en échec », bureau et téléphone — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- `PageDeConsole` : titre « Agences », sous-titre « Leur KYC, leur plan et leur activité. Ce qui attend une décision se lit dans la colonne KYC et dans les jetons. » ; « Nouvelle agence » par `<Geste geste="super_admin">`.
- **Jetons** (dans l'URL) : « Toutes · n » · « KYC à examiner · n » · « Passages en cours · n » (`super_admin` seul) · « Suspendues · n » · « Essai qui finit sous 7 j · n », comptes lus dans `meta.counts` ; recherche « Nom, ville, NINEA ou RCCM ».
- **Table de 40 px** (coque c, densité ×0,9), colonnes triables : Agence (nom, ville) · **KYC** (pastille + phrase : « Soumis il y a 3 j », « Vérifié jusqu'au 12 mars 2027 », « Expire dans 12 j » en ocre, « À compléter », « Rejeté ») · Plan (« Pro · 3 % », « Essai · 30 nov. ») · Biens · Membres · Revenu (30 j, F CFA) · Activité · Statut (Active, Inactive, Suspendue + motif en infobulle) · **une action** : « Examiner le KYC » (vers `/super-admin/kyc?dossier=<id>`) quand le KYC est soumis **et** que `platform.kyc.view` est porté, « Ouvrir » sinon.
- Pied : « 6 agences · triées par ce qui attend une décision, puis par activité · revenu des 30 derniers jours. » ; `viewer` : « … · lecture seule : la fiche s'ouvre en consultation. ».
- **Téléphone** (lisible) : lignes de 64 px (nom, ville, pastille KYC, plan), jetons défilants, aucune action de modération.
- `<title>` « Agences · Console Takussan » (`generateMetadata` ou titre de page cliente). Vocabulaire : plus de « Modération cross-tenant », « Dévérifier », « Licence » sans objet. `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Jeton « Passages en cours » montré au Support et à la Lecture | absent à ces niveaux | donnée : `pending_upgrade` et son compte sont réservés au `super_admin` (TCK-3080, page des passages réservée) |
| Colonne KYC détaillée (« Soumis il y a 3 j », « À compléter », « Rejeté · pièce illisible ») et jeton « KYC à examiner » pour le Support et la Lecture | « Vérifié jusqu'au … », « Expire dans 12 j » ou « Non vérifié » ; jeton absent | donnée : sous `platform.kyc.view`, l'API sert `kyc` réduit (TCK-3080, tranché : le `super_admin` seul lit le KYC, ADR-0047 § 1) |
| Noms, montants, échéances | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Décision 1a** : aucun « Vérifier », « Dévérifier », « Suspendre » ni « Lever » dans la liste ; `AgencyModerationCard.tsx` et les transitions `verify`/`unverify` d'`agency-moderation.ts` disparaissent (la fiche garde suspendre et lever, TCK-3084).
- **Le geste avant le lien**, pour les trois niveaux : « Nouvelle agence » au `super_admin` seul ; « Examiner le KYC » seulement si `/kyc` est ouvert au niveau (inventaire TCK-3035) ; tout `href` passe par l'inventaire.
- Filtres, recherche, dates, tri **et page dans l'URL** ; le lien vers la fiche porte la requête de la liste (`retour-de-liste.ts`, TCK-1742) et le retour la rend **entière**.
- **Pas de régression** (inventaire de l'audit, « Fonctions existantes : à garder ») : l'assistant « Nouvelle agence » (3 étapes, XOF par défaut, slug, administrateur, récapitulatif, toast « invitation envoyée à … ») ; filtres statut et vérification lus par l'accueil (`?status=`, `?is_verified=1`) ; dates de création ; tris nom (collation), membres, biens ; « Réinitialiser » désactivé sans filtre ; compte de résultats ; squelette, erreur, vide, pagination (15). **Retirés par décision** : les cartes, les transitions de modération dans la liste.
- `AgencyOnboardingDialog` et la page quittent la liste d'exceptions de la garde à cliquet de TCK-3037 si elles y figurent.

## Delta à produire

- [x] Page refaite en `PageDeConsole` : jetons, recherche, table triable, action contextuelle, téléphone en liste.
- [x] `AgencyModerationCard.tsx` retiré ; `agency-moderation.ts` réduit à `suspend`/`reinstate` (ou déplacé vers la fiche).
- [x] Références gelées de `console-f09-agences` a=a et entrée dans `references/retenues.json`.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — `super_admin` : une agence au KYC soumis porte « Examiner le KYC » vers `/super-admin/kyc?dossier=<id>` ; une agence vérifiée porte « Ouvrir » ; **aucun** texte « Vérifier », « Dévérifier », « Suspendre » dans la page (assertion sur le DOM entier). Ablation : réintroduire la carte → rouge.
- [x] AC2 — **Le geste avant le lien** : `viewer` ne voit ni « Nouvelle agence », ni « Examiner le KYC », ni les jetons « Passages en cours » et « KYC à examiner », et une agence au dossier soumis se lit « Non vérifié » ; `support` idem ; `super_admin` les voit tous. Ablation : retirer `<Geste>` de « Nouvelle agence » → le cas `viewer` rougit.
- [x] AC3 — Le jeton « KYC à examiner » envoie `filter[kyc]=to_review`, son compte est `meta.counts.kyc_to_review`, et l'URL porte `?kyc=to_review` ; recharger la page garde le filtre ; ouvrir une fiche puis « ← Agences » rend recherche, tri **et** page.
- [x] AC4 — La colonne KYC dit « Expire dans 12 j » (ocre) pour une agence `expiring` et « Vérifié jusqu'au 12 mars 2027 » pour une vérifiée ; le revenu se lit « 138 494 202 F ».
- [x] AC5 — Lecture en échec (500) : état gris « Liste momentanément indisponible » + « Réessayer » ; 403 : « Réservé » ; vide après filtre : « Aucune agence ne correspond à ce filtre aujourd'hui. » + « Voir toutes les agences ».
- [x] AC6 — Non-régression : l'assistant « Nouvelle agence » crée une agence (corps du `POST` inchangé) ; `?status=active&is_verified=1` venu de l'accueil filtre la table.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3083.json` : les cinq écrans de l'approche a, persona et route, état reproduit, rôles des composants de données, zones identiques (coque), alias ; références **gelées par ce ticket**.
- [x] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9, ADR-0107), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, les neuf colonnes tiennent sans défilement horizontal ; à 1024 et 768, `scrollWidth − innerWidth = 0` (la table se replie en lignes sous `md`).

## Hors périmètre

- `?dossier=<id>` est lu par la file KYC de TCK-3085 ; livré avant elle, le lien ouvre la file sans sélection (acceptable, aucun refus).

- Le contrat d'API (TCK-3080) ; la fiche (TCK-3084) ; la décision KYC (TCK-3085).
- Les cartes enrichies (approche B) et la liste à fiche latérale (approche C).
- L'export de la liste.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **Page** : `agencies/page.tsx` serveur (`garderPageDeConsole`, `<title>` « Agences · Console Takussan ») → `components/admin/super/agences/ListeDesAgences.tsx` : `PageDeConsole`, jetons (`PuceDeFiltre`, comptes de `meta.counts`), recherche/statut/vérification/dates, `DataTable` triable (nom, biens, membres, revenu, activité ; défaut `attention`), une action par ligne, liste de 64 px au téléphone, `EtatDeLecture` (« Liste momentanément indisponible » : variante `liste` ajoutée à la brique). Tout l'état dans l'URL (`q`, `sort`, `page`, `kyc`, `upgrade`, `trial_ending`, dates), `FILTRES_LISTE_AGENCES` étendu par bornes-prédicats : le retour de la fiche rend la liste entière.
- **Le geste avant la requête** : un paramètre d'URL réservé (`kyc=to_review|missing` sans `platform.kyc.view`, `upgrade` hors `super_admin`, tri inconnu) n'est jamais envoyé (l'API rendrait 422).
- **Retirés** : `AgencyModerationCard.tsx` et son test, clés `superAdmin.agencyCard`, `superAdmin.agencies`, `pages.agencies.sorts`. `agency-moderation.ts` était déjà réduit à `suspend`/`reinstate` (TCK-3080). Ni la page ni le dialogue ne figuraient au cliquet de TCK-3037.
- **Tests** : `agencies/__tests__/page.test.tsx` (17, remplace `page`, `status-seed`, `filtres-dans-l-url.tck-1742`) ; `requetes-du-front.json` régénéré (`fields` + 5 clés), `RequetesDuFrontTest` vert. **Ablations** (rouges, md5 restauré) : `<Geste>` de « Nouvelle agence » → viewer et support rouges ; bornage par niveau de l'URL → 1 rouge ; jetons réservés montrés à tous → 2 rouges ; carte réintroduite → AC1 rouge.
- **Écarts (le code fait foi)** : « Examiner le KYC » jugé par le geste de `/super-admin/kyc` dans l'inventaire (sentinelle `super_admin`, pas `platform.kyc.view`) et exige `dossier_id`. « Pro · 3 % », la ville en filtre, l'infobulle du motif de suspension : non servis par la liste. « Toutes » ne porte le total que sans jeton enfoncé. `fields[agencies]` reste inerte (liste écrite à la main). « Exporter » hors périmètre.
- **Fidélité** : fiche `TCK-3083.json` (écarts motivés), entrée `retenues.json` (`bureau1280`), références `console-f09-agences` a gelées (15 relevés : 5 écrans × téléphone, 1440, 1280). Débord 0 à 360, 768, 1024, 1280, 1440. AC-F2/F4/F5 (comparaison chiffrée) non faits : à la session.

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes (2026-12-03, clôture, 09b, briques, coque gelée) : voir l'historique git.

Relevés frais de tous les écrans de la fiche, après la dernière modification de la page : outil `scripts/fidelite/fidelite.mjs`, `releve` en série (`--attente 2500`), puis `compare` contre les références gelées. La fiche `TCK-3083.json` étend `TCK-3036.json`. Appareils : téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9). Front `localhost:3001`, API `:8002`. Les états absents de la base de dev sont semés dans des lignes NEUVES, sous le verrou `semis`, puis annulés : différence des tables après annulation limitée à `jobs` et `scheduled_task_runs` (le planificateur), plus les lignes `activity_log` « consultation de données personnelles » que la lecture d'une fiche écrit (comportement du produit, non semé). Les états vides passent par `--fixtures` (lecture BFF réécrite), les chargements par un perturbateur qui retient la lecture puis `resetQueries`. Rapports : `takussan-web/.fidelite/CLO3/TCK-3083/` (non versionné).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones (≤ 0,5 %) |
|---|---|---|---|---|---|
| agences a-0 · telephone | 21 | 13 | 7 · 24 | 13,66 | en-tête 0,01 · onglets 0,34 · barre du haut 0,01 |
| agences a-0 · 1440 | 75 | 50 | 26 · 31 | 5,6 | rail 0,09 · colonne 0,04 · tête de page 0 |
| agences a-0 · 1280 | 73 | 52 | 26 · 31 | 5,63 | rail 0,09 · colonne 0,04 · tête de page 0 |
| agences a-1 · telephone | 21 | 13 | 7 · 24 | 13,66 | en-tête 0,01 · onglets 0,34 · barre du haut 0,01 |
| agences a-1 · 1440 | 54 | 32 | 28 · 43 | 5,05 | rail 0,09 · colonne 0 · tête de page 0 |
| agences a-1 · 1280 | 45 | 41 | 28 · 43 | 5,13 | rail 0,09 · colonne 0 · tête de page 0 |
| agences a-2 · telephone | 21 | 13 | 7 · 24 | 13,66 | en-tête 0,01 · onglets 0,34 · barre du haut 0,01 |
| agences a-2 · 1440 | 70 | 23 | 6 · 19 | 1,77 | rail 0,09 · colonne 0,03 · tête de page 0 |
| agences a-2 · 1280 | 70 | 23 | 6 · 19 | 2,06 | rail 0,09 · colonne 0,03 · tête de page 0 |
| agences a-3 · telephone | 21 | 13 | 7 · 24 | 13,66 | en-tête 0,01 · onglets 0,34 · barre du haut 0,01 |
| agences a-3 · 1440 | 70 | 19 | 6 · 24 | 6,39 | rail 0,09 · colonne 0,03 · tête de page 0 |
| agences a-3 · 1280 | 70 | 19 | 6 · 24 | 6,29 | rail 0,09 · colonne 0,03 · tête de page 0 |
| agences a-4 · telephone | 21 | 13 | 7 · 24 | 13,66 | en-tête 0,01 · onglets 0,34 · barre du haut 0,01 |
| agences a-4 · 1440 | 70 | 24 | 7 · 24 | 1,75 | rail 0,09 · colonne 0,03 · tête de page 0 |
| agences a-4 · 1280 | 70 | 24 | 7 · 24 | 2,09 | rail 0,09 · colonne 0,03 · tête de page 0 |

États : a-0 à a-2 sur la base de dev plus les agences semées (Ziguinchor Logis suspendue, Teranga Résidences rejetée, Keur Immo Mbour et Teranga Logis soumises, Keur Fatou Immobilier, Ndar Immo) ; a-3 (chargement) par un perturbateur qui retient `/api/super-admin/agencies*` et réinitialise la requête de la liste : le squelette est enfin capturé ; a-4 par `--bloquer`. Téléphone : la référence est la même pour les cinq écrans (niveau Lecture) ; le relevé du produit est copié sur chacune.

**Défauts corrigés** : la fiche `TCK-3083.json` déclare `persona_par_appareil: { telephone: "console-viewer" }` (écrans 0, 2, 3, 4, avec motif) : la maquette téléphone dessine la barre d'onglets du niveau Lecture ; les relevés du téléphone étaient déjà pris au niveau Lecture. Les puces de filtre lisaient déjà les jetons de la petite puce (coque gelée).

**Écarts acceptés propres à la page** :
- **1 · Donnée** : noms, villes, revenus, compteurs, activité, nombre de lignes (10 agences contre 6 dessinées) ; d'où les décalages verticaux des lignes et de la légende.
- **4 · Choix assumé** (`## Livraison`, « Écarts ») : « Exporter » absent ; filtres ville et plan remplacés par statut, vérification et dates ; ville non servie par la liste. Au téléphone, « KYC à examiner » et « Passages en cours » ne sont pas rendus au niveau Lecture (jetons réservés : le geste avant la requête, `## Livraison`) ; la référence les dessine à ce niveau, incohérence de la maquette.
- **5 · Appariement** : libellé de recherche = `placeholder` du champ produit ; pastilles d'état appariées à la cellule `td`.
- a-4 (lecture en échec) : brique `EtatDeLecture` (icône, description, bouton), catégorie 2.

**AC-F3** : « Exporter » et `lucide-download` (`## Livraison`) ; « Dakar » et les villes (non servies, `## Livraison`) ; « KYC à examiner » et « Passages en cours » au téléphone (niveau Lecture) ; « Ouvrir », « hier », « Essai », « À compléter » des lignes dessinées sans pendant en base (donnée).

**AC-F4** : toutes les zones ≤ 0,5 % sur les quinze relevés (barre d'onglets du téléphone 0,34 % : la coque gelée l'a ramenée de 10,5 %).

**Écarts acceptés communs à la famille** (ADR-0142, « La coque gelée (2026-12-04) », cités et non rouverts) :
- **2 · Brique partagée** : `ui/Dialog` (voile, position — position résolue, lot fidélité 5 —, largeur ; rail, colonne et tête de page à 75-99 % sous le voile de tout dialogue, feuille ou visionneuse) ; filet transparent de `Button` (`bordure 0 → 1` ; résolu, lot fidélité 5) ; pastille d'état 22/12 ; `X` de fermeture 14,4 contre 18 px ; trait 2 contre 1,9 des icônes lucide ; `EmptyState` et `EtatDeLecture` (icône, largeur de la description ; `EmptyState` résolu, lot fidélité 5).
- **3 · Encre opaque** (TCK-658) : entrées de la colonne et icônes de la barre du téléphone `rgba(31,24,17,0.8)` → `rgb(76,70,65)`, et tout texte atténué de la maquette rendu en `text-encre-douce` / `text-muted-foreground`.
- **5 · Appariement de l'outil** : cellule `td` de 40 px de la maquette appariée à la pastille du produit (`hauteur 40 → 22`, `fond`, `rayon`, `marges`) ; libellés appariés à un homonyme d'une autre région (en-tête de colonne et libellé de dialogue, puce et ligne) ; écrans du téléphone sans `ligne …` déclarée côté maquette (`AM ligne …`).

**AC-F3 — absents, motif commun** : « Aller au contenu principal » (lien d'évitement `sr-only` du produit, absent des maquettes) et « Service dégradé » (pastille de la colonne quand le courrier de dev est en repli, état de l'environnement) sont absents de la maquette sur tous les écrans. Le fil « … » de la maquette contre « Retour aux … » du produit est l'en-tête de détail de la coque (ADR-0142, coque gelée). Tout autre absent est nommé ci-dessous avec sa catégorie.
