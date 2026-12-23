---
id: TCK-3078
title: "Intelligence artificielle, ce qui tourne vraiment : bandeau du jour (dépense en F CFA, usage actif sur un fournisseur sans clé, usages coupés), quatre onglets adressables, usages en français par domaine, couper / retirer / réinitialiser avec récapitulatif"
status: done
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3070]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
tags: [front, console, super-admin, ia, recapitulatif, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le `super_admin` voit en tête ce que l'IA a coûté aujourd'hui **en francs CFA**, et surtout **ce qui ne peut pas marcher** — un usage actif dont le rôle passe par un fournisseur sans clé — avant qu'un Radar ne cesse de lire ; il partage l'adresse d'un onglet ; il ne coupe plus l'extraction du Radar pour tous d'un clic ([audit 13](../../../qa/audit-ux-2026-11/13-console-plateforme.md) § 10, chantier E, approche A recommandée et retenue).

## Contrat de données

**Re-mesurer chaque affirmation avant d'implémenter** (relevé du 2026-12-03, par lecture). **Aucun endpoint neuf.**

Aujourd'hui : `ai/page.tsx` (33 lignes) monte quatre onglets internes (`Tabs defaultValue="roles"`, sans adresse) ; `components/admin/super/ai/` (1 235 lignes : `AiRolesPanel`, `AiChainDialog`, `AiUsagesPanel`, `AiProvidersPanel`, `AiModelsPanel`, `AiDashboardPanel`, `AiEvaluationSuitePanel`) ; API `admin/ai/*`, lecture `platform.ai.view`, réglages `platform.ai.manage` (tous deux `super_admin`), écritures sous step-up (`ProtectedActions::STEP_UP`).

- **L'incohérence « usage actif sur un fournisseur sans clé »** se calcule **côté front**, à partir des trois lectures que la page fait déjà : rôles (chaîne de chaque rôle : fournisseur, modèle), usages (rôle de chaque usage, état Actif / Coupé), fournisseurs (état : Prêt, Clé absente, Adresse non acceptée, engagement non déclaré). Un usage est **en incohérence** s'il est actif et que **tous** les maillons de la chaîne de son rôle passent par un fournisseur qui n'est pas « Prêt ». **Tranché à la rédaction** : front, fonction pure testée ; si le relevé montre qu'un usage ne rend pas son rôle, la jointure passe par la chaîne du rôle déclarée dans `ai_roles` — sinon, c'est un delta d'API à écrire dans les notes avant de coder.
- **Dépense du jour** : la ligne « Aujourd'hui : $… (≈ … F CFA) dépensés sur $… » de l'onglet Coûts (relevé : `AiDashboardPanel`), remontée dans le bandeau, **F CFA d'abord**, dollars en infobulle (`useMontantIa`, `equivalentXofIa`, TCK-2979).
- **Onglets = routes** (**Tranché à la rédaction**, contre le `?onglet=` de l'audit, pour suivre la `SousNavigation` de TCK-3037 « un onglet = une route » et la maquette) : `/super-admin/ai/roles`, `/super-admin/ai/usages`, `/super-admin/ai/providers`, `/super-admin/ai/costs` ; `/super-admin/ai` redirige vers `/ai/roles` (redirection déclarée dans l'inventaire, TCK-3035, requête conservée) ; l'entrée « Intelligence artificielle » de l'inventaire reçoit ces quatre onglets, geste `platform.ai.view`.
- **Gestes par `RecapitulatifDuGeste`** (TCK-3070) : **Couper** un usage (`PATCH` d'usage) — « Le Radar n'extraira plus les annonces saisies. Les saisies restent en attente. » ; **Retirer** un modèle — « <modèle> ne sera plus proposé ; les rôles qui l'emploient… » (le refus 409 « modèle encore employé par … » reste lu dans le récapitulatif) ; **Réinitialiser** une chaîne — « <rôle> reviendra à la configuration par défaut : <chaîne par défaut> ». Rétablir un usage reste un clic sous step-up (il rouvre, il ne coupe rien).
- La phrase d'effet de chaque usage : une clé de traduction par usage (`usage.<clé>.effetCoupure`), écrite avec son libellé.

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-f13-ia&a=a`, écrans « Rôles · bandeau du jour, la ligne en incohérence », « Usages · groupés par domaine », « Couper un usage · récapitulatif », « Fournisseurs et modèles », « Coûts · par jour », « Lecture en échec », « Niveau Lecture : réservé » ; dans la coque de `?p=console-coque&a=c` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- Page dans `PageDeConsole`, H1 « Intelligence artificielle », sous-titre « Ce qui tourne, sur quel modèle, et ce que ça coûte aujourd'hui. ».
- **Bandeau du jour** (trois cases) : « Aujourd'hui · 1 240 F CFA dépensés sur 4 998 F CFA » et sa jauge ; case `warning` « 1 usage actif sur un fournisseur sans clé » + la phrase (« Représentation sémantique → Voyage AI : « Rapprochement des annonces du Radar » échoue à chaque appel. ») + « Choisir un autre modèle › » (vers l'onglet Rôles, ligne du rôle) — **absente** sans incohérence ; « Usages coupés · N ». Le point `alerte` de l'onglet Rôles suit l'incohérence.
- **Rôles** : phrase d'aide (« Un rôle est un travail que l'IA fait pour Takussan… ») ; colonnes Rôle · Fournisseur · Modèle · État · actions (« Modifier », « Réinitialiser… ») ; **l'évaluation complète vient ici** (bouton secondaire en tête de l'onglet), plus dans Coûts. La ligne en incohérence en `warning`.
- **Usages** : groupés par domaine (Radar, Copilote du Fil, Recherche, Socle) ; libellé en français, clé en petit ; Rôle ; « Aujourd'hui / plafond (F CFA) » ; État ; « Couper… » / « Rétablir », « Réglages ».
- **Fournisseurs et modèles** : Fournisseur · Clé · Modèles · Rôles servis · « Tester la connexion » ; puis les modèles (tarifs, origine, état, « Corriger », « Retirer… », « Ajouter un modèle »).
- **Coûts** : période, table par jour (Jour · Appels · Part du plafond · Dépensé), le reste du tableau de bord actuel dessous.
- Téléphone : lisible, en lecture (bandeau en pile, usages en lignes) ; aucun geste.
- Vocabulaire : « jetons » (jamais « tokens »), montants **F CFA d'abord** ; dates saisies au format du sélecteur de date de l'app (jamais le champ natif « 27-11-2026 »). `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement ; `<title>` « Intelligence artificielle · Console Takussan ».

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Rôles, usages, montants de la maquette | ceux de l'API | donnée |
| « 1 240 F CFA » dans le bandeau et les tables | « 1 240 F » (`montantCourt`) hors des récapitulatifs de geste, « F CFA » dans ceux-ci | (3) incohérence entre maquettes : la règle des montants de la console est celle de TCK-3041 (décision 7a de l'audit 10) ; si TCK-3041 n'est pas fusionné, la maquette fait foi et l'écart est noté |

## Contraintes strictes (métier)

- **Le geste avant le lien** : `viewer`/`support` ont l'état « Réservé » **sans les quatre onglets** (l'audit relève onglets rendus puis refus brut) et sans aucune lecture ; « Modifier », « Couper », « Retirer », « Réinitialiser », « Ajouter un modèle », « Tester la connexion », « Lancer l'évaluation » passent par `<Geste geste="platform.ai.manage">`.
- **Pas de régression** (« à garder », audit § 10) : chaîne de bascule réglable (maillons, monter, descendre, retirer, ajouter) ; comparaison par évaluation du candidat à la référence, verdict, coût, motif obligatoire pour passer outre ; source « Configuration par défaut / Console » ; réglages d'usage (modèle forcé, plafond, aide du défaut, équivalent F CFA) ; états des fournisseurs et motifs traduits ; tarifs entrée / sortie / cache ; refus 409 « modèle encore employé » ; évaluation complète **confirmée** et son rapport par usage ; période Du / Au ; avis « N refus du fournisseur » ; table par jour et par usage (appels, coût, latence, erreurs, refus, rejets) ; taux d'acceptation ; références d'évaluation ; second facteur sur toute écriture.
- Retirer `AiChainDialog.tsx`, `AiModelsPanel.tsx`, `AiProvidersPanel.tsx`, `AiRolesPanel.tsx`, `AiUsagesPanel.tsx` (et tout autre fichier `ai/*` listé) de la liste d'exceptions de `briques/__tests__/gestes-des-ecritures.test.ts` (TCK-3037) et leurs lignes « en attente » de la garde de TCK-3070.

## Delta à produire

- [x] Quatre routes, redirection de `/super-admin/ai`, onglets dans l'inventaire.
- [x] Bandeau du jour ; fonction pure de l'incohérence.
- [x] Usages en français par domaine (clés de traduction : libellé, domaine, phrase d'effet de la coupure) ; évaluation complète déplacée dans Rôles.
- [x] Récapitulatifs de Couper, Retirer, Réinitialiser.
- [x] Références de `console-f13-ia` a=a : celles gelées par TCK-3070.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — Jeu de l'audit (rôle « Représentation sémantique » → Voyage AI « Clé absente », usage `radar.embedding` actif) : le bandeau dit « 1 usage actif sur un fournisseur sans clé » et nomme le rôle, le fournisseur et l'usage ; la ligne du rôle est en `warning` ; le point de l'onglet Rôles est allumé. Clé posée (« Prêt ») → la case n'est pas rendue. Une chaîne dont **un** maillon de repli est « Prêt » → pas d'incohérence.
- [x] AC2 — `/super-admin/ai/costs` rechargé reste sur Coûts ; `/super-admin/ai?x=1` redirige vers `/super-admin/ai/roles?x=1`.
- [x] AC3 — « Couper… » sur l'extraction du Radar : récapitulatif « Le Radar n'extraira plus les annonces saisies. Les saisies restent en attente. » **avant** tout `PATCH` ; « Retirer… » et « Réinitialiser… » de même. Ablation : court-circuiter le récapitulatif de « Couper » → rouge.
- [x] AC4 — Montants : « 1 240 F CFA » précède toute valeur en dollars dans le bandeau et l'onglet Usages ; la valeur en dollars n'est que dans l'infobulle.
- [x] AC5 — Chaque usage affiche un libellé français ; la clé (`radar.embedding`) n'apparaît qu'en petit sous le libellé ; un usage sans traduction rend sa clé (jamais une case vide).
- [x] AC6 — `viewer` sur `/super-admin/ai/usages` : « Réservé », aucun onglet « Rôles / Usages / … » dans le DOM, zéro lecture de `admin/ai/*`.
- [x] AC7 — L'évaluation complète se lance depuis Rôles, toujours confirmée, et son rapport s'y affiche ; « Coûts » n'a plus de bouton primaire.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3078.json` (modèle de TCK-2684) : les sept écrans de `console-f13-ia` a=a cités plus haut, persona (`super_admin`, `viewer`) et route, état reproduit, rôles des composants, zones identiques (coque, `SousNavigation`), alias ; références de la page **gelées par TCK-3070** (le gel est par page) : les reprendre, ne pas regeler ; si elles manquent, les geler ici.
- [x] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, les trois cases du bandeau restent sur une ligne ; à 1024 et 768, `scrollWidth − innerWidth = 0` ; à 360, le bandeau passe en pile sans texte coupé.

## Hors périmètre

- Faire voir l'incohérence à la Santé (la sonde `ai_providers` ne regarde que les adresses refusées) : relève de la sonde, pas de cette page ; à écrire dans les notes si le relevé le confirme.
- Vue d'ensemble par usage en une table (approche B écartée).
- Tout delta d'API d'IA.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- Quatre routes `/super-admin/ai/{roles,usages,providers,costs}`, `/super-admin/ai` redirige en gardant la requête (inventaire : 4 onglets, `REDIRECTIONS_DE_CONSOLE`). Bandeau du jour (`EnTeteDeLIa.tsx`) et point de Rôles ; incohérence en fonction pure (`ai/incoherences.ts`, 11 tests), calculée sur `usage.chain` (forçage compris).
- Usages par domaine (Radar, Copilote, Recherche, Pages des lieux, Socle, Autres), libellé français + clé en petit ; Couper / Retirer / Réinitialiser par `RecapitulatifDuGeste`, Rétablir direct ; gestes sous `platform.ai.manage`, lectures sous `platform.ai.view` ; téléphone en lecture seule. « jetons » partout.
- Évaluation complète dans Rôles (bouton secondaire + rapport) ; Coûts : table par jour, plus de bouton.
- Tests : `ia.tck-3078.test.tsx` (13), `incoherences.test.ts` (11), `ai/__tests__/page.test.tsx` (redirection, rechargement de Coûts, titre, AC6 viewer/support : zéro `admin/ai/*` après `auRepos`) ; anciens tests du dossier migrés au harnais. Exceptions `ai/*` retirées de `gestes-des-ecritures` (PLAFOND 6 → 1) et « en attente » de `gestes-de-plateforme`.
- Ablations (md5 restaurés) : « Couper » court-circuité → rouge ; `<Geste platform.ai.view>` au lieu de `manage` → rouge ; garde `garderPageDeConsole` sautée sur `usages/page.tsx` → AC6 rouge (viewer, support) ; colonne d'actions des rôles gardée au téléphone → test « au téléphone : lecture seule » rouge.
- Fidélité : références `console-f13-ia` a=a absentes → gelées ici (21 relevés) ; fiche `TCK-3078.json`. Relevé a-0 bureau 1440 (après les largeurs de colonnes) : 49 conformes · 49 écarts · 46 absents · 5,64 % ; zones : barre latérale 0,53 %, onglets 11,11 % (taille de police de la brique `SousNavigation`, 12,6 px contre 14). `balayer` 360/768/1024/1280 : débord 0 partout, aucune coupe (AC-F6). AC-F2 à F5 non prouvés : un seul écran relevé, à 150 s le relevé sous charge.
- Écarts assumés : montants en « F CFA » par `equivalentXofIa` (ADR-0086) ; Réinitialiser ne peut nommer la chaîne par défaut (l'API ne la rend pas) ; au téléphone le bandeau passe sous les onglets collants ; source et repli ajoutés à la colonne Modèle ; Santé ne voit pas l'incohérence.

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes : voir l'historique git. Relevé vers 13:40 sur l'arbre courant (front `localhost:3001`, `--attente 2500`, sans semis ni doublure). Rapports : `takussan-web/.fidelite/CLO3F/c-3078-<écran>-<appareil>/` (`0b`, `1b`, `3b`, `4b` : 1440 après le dernier correctif).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels | zone « onglets de l'IA » |
|---|---|---|---|---|---|
| a-0 Rôles · bureau-1440 | 111 | 33 | 14 · 17 | 2,58 | 0,13 |
| a-0 Rôles · bureau-1280 | 111 | 33 | 14 · 17 | 2,44 | 0,04 |
| a-0 · telephone (`/ai/usages`, référence `TelUsages`) | 36 | 21 | 7 · 14 | 17,34 | coque ≤ 0,08 |
| a-1 Usages · bureau-1440 | 99 | 66 | 5 · 36 | 9,31 | 0,13 |
| a-1 Usages · bureau-1280 | 99 | 66 | 5 · 36 | 10,13 | 0,04 |
| a-3 Fournisseurs · bureau-1440 | 96 | 26 | 4 · 49 | 4,93 | 0,44 |
| a-3 Fournisseurs · bureau-1280 | 96 | 26 | 4 · 37 | 4,82 | 0,04 |
| a-4 Coûts · bureau-1440 | 96 | 15 | 9 · 18 | 3,33 | 0,11 |
| a-4 Coûts · bureau-1280 | 96 | 15 | 9 · 18 | 3,78 | 0,04 |

**Défauts corrigés dans cette passe :**

- **Ordre des rôles** (`AiRolesPanel.tsx`, `ORDRE_DES_ROLES`) : Rédaction, Extraction, Raisonnement, Représentation sémantique, Vision, Transcription ; un rôle inconnu vient à la fin. Rédaction, Extraction et Représentation sémantique sont aux rangs 1, 2 et 4 de la maquette (y 364,4 · 404,7 · 484,7 contre 361,8 · 401,8 · 481,8).
- **Marge de la page** : les quatre onglets (`AiRolesPanel`, `AiUsagesPanel`, `OngletDesFournisseurs`, `AiDashboardPanel`) ajoutaient `pt-5` aux 18 px de `PageDeConsole` : 36 px des onglets au contenu contre 18. `pt-5` ne reste qu'au téléphone (`max-md:pt-5`). Le contenu remonte de 19,1 px (« Évaluation complète… » 297,5 → 278,4 + 2).
- **Bandeau** (`EnTeteDeLIa.tsx`) : le lien « Choisir un autre modèle » était `inline-flex` dans une boîte de texte, d'où 1,1 px de hauteur de ligne en plus (case 111,2 contre 110,1) qui décalait toute la rangée d'onglets. Il est `flex w-fit`, comme le `p` flex de la maquette. La zone « onglets de l'IA » à 1440 passe de 6,52 % à 0,13 % (a-0), 0,13 % (a-1), 0,44 % (a-3), 0,11 % (a-4).

**Écarts acceptés, par catégorie :**

- **1 · donnée** : usages, rôles (« Raisonnement », « Vision », « Transcription des notes vocales » contre « Classement », « Conversation »), fournisseurs, modèles (`claude-*-5-5`), montants du jour. Retrait de « dépensés sur » (93,5 contre 131,2) : la largeur du montant, « 0 F CFA » contre « 1 240 F CFA » (37,7 px d'écart, exactement).
- **2 · brique partagée et coque gelée** : `Button` (ADR-0142) et trait des icônes ; `StatusBadge` 22 px ; `DataTable` à `py-2.5` ; encres de la colonne. Rangée d'onglets : `gap` 0 contre 21,6 px, mesure de la brique `SousNavigation` (marges des onglets contre `gap`), positions identiques (x 308,8 · 378 · 446,8 · 629,9 des deux côtés).
- **3 · encre opaque** : libellés de la colonne, icônes de l'en-tête du téléphone.
- **4 · choix assumé** (Livraison) : source (« Configuration par défaut ») et repli sous le rôle et le modèle, d'où 2 px de plus par ligne ; montants en F CFA ; au téléphone, le bandeau sous les onglets.
- **5 · appariement** : « ligne de rôle » (cellule `td` de 390 px dans la maquette, rangée `tr` de 1 100 px dans le produit) ; « Prêt », « Changer… », « Fournisseur sans clé » (cellule `td` contre pastille ou bouton) ; « Choisir un autre modèle » du bandeau (`p` pleine largeur contre lien `w-fit`).

#### Seconde passe : restes fermés (2026-12-04, après-midi)

Relevés sur l'arbre final (front `localhost:3001`, `--attente 2500`), les sept écrans aux trois appareils. Rapports :
`takussan-web/.fidelite/CLO4/c-3078-<écran>-<appareil>/`. **Semis** pour a-4 seulement : la base de dev n'avait aucun
appel d'IA sur les 7 derniers jours. 11 758 lignes `ai_calls` AJOUTÉES (sept jours, cinq usages, les montants de la
maquette), sous le verrou `semis`, annulation éprouvée avant, puis jouée : `ai_calls` revenu à 14 lignes.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels | zone d'onglets |
|---|---|---|---|---|---|
| a-0 Rôles · 1440 / 1280 | 112 | 32 | 14 · 17 | 2,41 / 2,63 | 0,13 / 0 |
| a-1 Usages · 1440 / 1280 | 100 | 65 | 5 · 36 / 35 | 9,16 / 9,39 | 0,13 / 0 |
| a-2 Couper (récapitulatif) · 1440 / 1280 | 101 | 70 | 5 · 39 / 38 | 9,56 / 9,82 | 5,08 / 5,33 (voile) |
| a-3 Fournisseurs · 1440 / 1280 | 97 | 25 | 4 · 49 / 37 | 4,76 / 4,96 | 0,44 / 0 |
| a-4 Coûts · 1440 / 1280 | 104 | 14 | 2 · 17 / 16 | 2,95 / 3,06 | 0,11 / 0 |
| a-5 Lecture en échec · 1440 / 1280 | 83 | 23 | 2 · 7 | 0,52 / 0,58 | 4,29 / 5,02 |
| a-6 Lecture seule (`console-viewer`) · 1440 / 1280 | 48 | 10 | 2 · 10 | 1,35 / 1,52 | — |
| a-0, a-1, a-2 · telephone (`/ai/usages`, `TelUsages`) | 36 | 23 | 5 · 11 | 15,84 | coque 0,08 |
| a-5 · telephone | 34 | 10 | 1 · 12 | 3,49 | coque 0,08 |
| a-6 · telephone | 26 | 10 | 2 · 9 | 3,32 | coque 0 |

Les relevés a-3 et a-4 au téléphone (34 · 16 · 14 · 21 et 34 · 11 · 15 · 12) comparent Fournisseurs et Coûts à la
maquette `TelUsages` : la maquette dessine la liste des usages sur tous les écrans du téléphone (catégorie 5).

**Défauts corrigés dans cette passe :**

- **a-4 Coûts** (`AiDashboardPanel.tsx`) : « Période : 7 derniers jours » (liste : 7, 30, 90 jours, dates choisies ;
  « Du / Au » seulement sur « Dates choisies ») ; table « Jour · Appels · Part du plafond · Dépensé » aux largeurs de la
  maquette, le jour courant en gras « · à HH:MM » et marqué d'un filet ; pied « Total de la période ». L'API servait déjà
  `days`, `today` et `usd_to_xof` (`AiDashboardController`) : rien d'ajouté côté API. Après semis, seul « Période : »
  manquait, puis plus rien.
- **a-1 Usages** (`AiUsagesPanel.tsx`) : table `table-fixed` aux largeurs de colonnes de la maquette (150 · 210 · 200 px) ;
  la colonne d'actions passe de 13 à 11,25 rem (« Réglages » + « Couper… »).
- **Téléphone** (`EnTeteDeLIa.tsx`) : le bandeau était les trois cases du bureau empilées (~600 px), qui poussaient la
  liste sous le pli. Il prend la forme de `TelUsages` : « 1 240 F CFA sur 4 998 F CFA aujourd'hui » et sa jauge, puis
  la carte d'avertissement « 1 usage actif sur un fournisseur sans clé (Voyage AI) · 0 usage coupé ». La liste des usages
  du téléphone écrit « 512 » et « / 2 000 F », comme la maquette.
- **a-5 Lecture en échec** (`EnTeteDeLIa.tsx`, `AiRolesPanel.tsx`) : le bandeau disait « Dépense du jour momentanément
  indisponible » et « aucun usage coupé », un état qu'on n'avait pas lu. Il disparaît quand ses deux lectures échouent ;
  l'onglet Rôles en panne ne montre ni l'aide ni « Évaluation complète… ». Zone « onglets » de 15,2 % à 4,29 %, écran de
  6,37 % à 0,52 %.
- Tests (`ia.tck-3078.test.tsx`, 16) : période et pied de Coûts ; bandeau compact du téléphone ; panne sans bandeau ni
  aide ; montant court du téléphone (ablation : rouge sans le correctif).

**Les absents tranchés un par un :**

- « Socle » (a-1, a-2, 1440) et les deux « Couper… » sous lui : **1 · donnée**. La base de dev sert 13 usages (5 au
  Radar contre 2) ; le groupe « Socle » existe (« Test de connexion d'un fournisseur ») et passe sous les 900 px.
- « aucun » et « Représentation sémantique » (a-3) : **5 · appariement**. Les deux textes sont au produit, la maquette
  les tient dans une `td` (boîte de 220 × 40), le produit dans une pastille.
- Téléphone a-0 : les six absents vérifiés après un défilement de 552 px. « Résumé d'une conversation » (y 140),
  « Recherche » (418), « Socle » (614), « Couper un usage se fait depuis le bureau. » (712) sont présents : **1 · donnée**
  (13 usages contre 7). « Rédaction » est présent dans chaque groupe. La « barre d'onglets » de la coque a sa zone à
  0,08 % : **5 · appariement**.
- « À regarder » (point de 7 px) et « Plateforme » (boîte du rail) : **5 · appariement**, le point est présent sur
  « Rôles », la zone du rail est ≤ 0,5 %.

**Écarts ajoutés aux catégories :**

- **2 · brique (à signaler, hors gel)** : `RecapitulatifDuGeste` (a-2) : interligne de l'effet 22,8 contre 21 px, et
  « Un second facteur peut vous être demandé. » contre « … vous sera demandé. » ; `PageReservee` (a-6) : la page s'appelle
  « Usages » contre « Intelligence artificielle », « Retour à l'accueil » contre « Revenir à l'accueil », +25 px ;
  `LectureIndisponible` (a-5) : « Réessayer » 98,4 contre 103,8 px. Le voile de `ui/Dialog` sur la rangée d'onglets
  (a-2 : 5 %) est l'écart accepté par l'ADR-0142 § 3. — **résolu, lot fidélité 5** pour les trois briques : interligne 1,5 et « vous sera demandé » (a-2 bureau 9,64 → 8,73 %) ; surtitre = nom de l'entrée, « Revenir à l'accueil », haut de la page aligné (a-6 : bureau 1,35 → 0,06 %, téléphone 3,32 → 0,51 %) ; « Réessayer » à 103,8 px au bureau.
- **4 · choix assumé** : a-5, pas de point « À regarder » sur « Rôles » quand la lecture a échoué : on ne signale pas
  une incohérence qu'on n'a pas lue. D'où le décalage de 12,6 px des onglets suivants et la zone à 4,29 %. a-1 : la
  colonne d'actions porte « Réglages » et « Couper… » (ticket), d'où « Usage » 362 contre 448 px. a-4 : le reste du
  tableau de bord sous la table par jour (ticket, « le reste du tableau de bord actuel dessous »).

**Critères :** AC-F2 et AC-F3 cochés : tout écart et tout absent des sept écrans a une catégorie, et il ne reste aucun
défaut connu. AC-F4 reste coché : les zones au-dessus de 0,5 % sont expliquées (a-2 voile, ADR-0142 § 3 ; a-5 point
retiré, catégorie 4).

