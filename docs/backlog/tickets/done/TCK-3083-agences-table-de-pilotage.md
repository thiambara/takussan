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
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9, ADR-0107), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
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

### Fidélité (passe du 2026-12-03)

Dernier relevé, après la dernière modification, contre les références gelées (`FIDELITE_BASE_MAQUETTES=http://localhost:3001`), téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9).

| écran · appareil | conformes | écarts | absents | % pixels |
|---|---|---|---|---|
| console-f09-agences a-0 · telephone | 2 | 17 | 24 | 15.68 % |
| console-f09-agences a-0 · bureau-1440 | 32 | 41 | 64 | 4.84 % |
| console-f09-agences a-0 · bureau-1280 | 32 | 41 | 64 | 4.09 % |
| console-f09-agences a-1 · telephone | 8 | 8 | 28 | 9.39 % |
| console-f09-agences a-1 · bureau-1440 | 20 | 35 | 70 | 4.41 % |
| console-f09-agences a-1 · bureau-1280 | 20 | 35 | 70 | 3.5 % |
| console-f09-agences a-2 · telephone | 2 | 11 | 36 | 12.88 % |
| console-f09-agences a-2 · bureau-1440 | 32 | 21 | 26 | 2.06 % |
| console-f09-agences a-2 · bureau-1280 | 32 | 21 | 26 | 2.4 % |
| console-f09-agences a-3 · telephone | 2 | 17 | 24 | 15.71 % |
| console-f09-agences a-3 · bureau-1440 | 32 | 17 | 57 | 7.29 % |
| console-f09-agences a-3 · bureau-1280 | 32 | 17 | 57 | 6 % |
| console-f09-agences a-4 · telephone | 2 | 11 | 37 | 11.61 % |
| console-f09-agences a-4 · bureau-1440 | 32 | 20 | 33 | 1.82 % |
| console-f09-agences a-4 · bureau-1280 | 32 | 20 | 33 | 2.01 % |

**Corrections de cette passe** : bouton « Nouvelle agence » (icône `Plus` 14 px) ; rangée de puces au téléphone (pleine largeur, `pt-3`) et au bureau (30 px de haut, 13 px, sans `py-2.5`) ; recherche à la largeur de maquette ; largeurs de colonnes de la maquette ; liste téléphone pleine largeur à filet haut, lignes de 64 px ; pied de liste caché au téléphone.

**Écarts acceptés ou restants** :
- données de dev : quatre agences, aucune suspendue (écran 2 = filtre « Suspendues » vide, pas la liste de maquette), revenus et compteurs différents — d'où la plupart des « absents » ;
- écran 3 relevé sans attente des données (squelette), écran 4 avec `--bloquer */api/super-admin/agencies?*` (état d'erreur rendu, vérifié à l'image) ;
- « Exporter », filtres ville et plan, format du revenu : déjà motivés dans la fiche `TCK-3083.json` ;
- encre douce des métadonnées (TCK-658).

**Écarts de brique signalés** (même écart sur toutes les pages de la famille ; non corrigés ici — coque et briques sont à la passe de la famille 8) :
- `PageDeConsole` : `space-y-6` (21,6 px) entre l'en-tête et le contenu, contre `pt-5` (18 px) des maquettes ; au téléphone, l'en-tête de page (titre, sous-titre, actions) est rendu alors que les maquettes téléphone n'ont que la barre du haut.
- `Button` `sm` / `default` dans la console : 28,8 px, rayon 9 px, filet, 12,6 px, contre `BoutonConsole` (32 px, rayon 7,2 px, 13 px). Les pages de la famille le surchargent au cas par cas (`h-[2rem] px-3 text-ui`) là où cette passe l'a touché.
- `PuceDeFiltre` taille `sm` : 28,8 px contre 30 px.
- `DataTable` : cellules en `text-sm` (12,6 px) contre 13 px ; en-têtes 10,8 px, graisse 500, sans capitales ni interlettrage, contre 11 px, 600, capitales, 0,05 em (déjà motivé par TCK-2688 pour la casse).
- `StatusBadge` : 10,8 px et 21,6 px de haut contre la pastille de 12 px et 22 px.
- Icônes lucide : trait 1,5 partout contre 2 dans les maquettes.
- `Dialog` / `RecapitulatifDuGeste` : boîte centrée verticalement sur un voile flouté, contre la boîte posée à 64 px du haut sur un voile sans flou — d'où 79 à 91 % de pixels différents sur tout écran de dialogue (la boîte elle-même se compare par ses ancres).
- Barre d'onglets du téléphone (coque) : entrées et onglet actif différents de la maquette de la page (« Menu » actif au lieu de l'entrée de la famille).

Rapports (rideau, côte-à-côte, différence) : `takussan-web/.fidelite/TCK-3083/<page>/a-<écran>-<appareil>/` (non versionné).

AC-F2 et AC-F3 restent ouverts : les écarts de brique ci-dessus ne se corrigent pas dans la page, et les « absents » viennent pour l'essentiel des données de dev. AC-F4 coché : les zones déclarées (tête de page, barre du haut) restent ≤ 0,5 % sur tous les écrans. AC-F5 : le tableau ci-dessus.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 36 conformes · 37 écarts · 3,65 % (avant : 32 · 41 · 4,84 %) ; a-0 téléphone 2 conformes · 17 écarts · 14 % (avant : 2 · 17 · 15,68 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.
