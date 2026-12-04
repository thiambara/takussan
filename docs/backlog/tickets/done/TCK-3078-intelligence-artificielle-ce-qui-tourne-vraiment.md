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
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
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

### Fidélité (passe du 2026-12-03)

Relevé `releve` + `compare` sur `console-f13-…` a=a, persona du ticket, `FIDELITE_BASE_MAQUETTES=http://localhost:3001` ; rapports dans `takussan-web/.fidelite/TCK-3078/` (`cote-a-cote.png`, `rapport.json` par écran × appareil).

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels |
|---|---|---|---|---|---|
| a-0 Rôles · bandeau du jour, la ligne en incohérence | telephone | 34 | 12 | 14 + 19 | 12.01 % |
| a-0 Rôles · bandeau du jour, la ligne en incohérence | bureau-1440 | 88 | 45 | 13 + 33 | 5.59 % |
| a-0 Rôles · bandeau du jour, la ligne en incohérence | bureau-1280 | 89 | 44 | 13 + 33 | 5.72 % |
| a-1 Usages · groupés par domaine | telephone | 36 | 19 | 9 + 14 | 12.16 % |
| a-1 Usages · groupés par domaine | bureau-1440 | 88 | 71 | 11 + 42 | 10.71 % |
| a-1 Usages · groupés par domaine | bureau-1280 | 89 | 70 | 11 + 42 | 10.46 % |
| a-2 Couper un usage · récapitulatif | telephone | 36 | 19 | 9 + 14 | 12.16 % |
| a-2 Couper un usage · récapitulatif | bureau-1440 | 89 | 76 | 11 + 46 | 85.74 % |
| a-2 Couper un usage · récapitulatif | bureau-1280 | 90 | 75 | 11 + 46 | 84.48 % |
| a-3 Fournisseurs et modèles | telephone | 34 | 16 | 14 + 21 | 11.87 % |
| a-3 Fournisseurs et modèles | bureau-1440 | 88 | 32 | 6 + 56 | 5.88 % |
| a-3 Fournisseurs et modèles | bureau-1280 | 89 | 31 | 6 + 47 | 5.61 % |
| a-4 Coûts · par jour | telephone | 34 | 11 | 15 + 15 | 11.39 % |
| a-4 Coûts · par jour | bureau-1440 | 88 | 21 | 11 + 23 | 3.77 % |
| a-4 Coûts · par jour | bureau-1280 | 89 | 20 | 11 + 23 | 3.82 % |
| a-5 Lecture en échec | telephone | 34 | 9 | 2 + 18 | 13.6 % |
| a-5 Lecture en échec | bureau-1440 | 78 | 26 | 4 + 19 | 10.33 % |
| a-5 Lecture en échec | bureau-1280 | 78 | 26 | 4 + 19 | 10.17 % |
| a-6 Niveau Lecture : réservé | telephone | 29 | 7 | 2 + 10 | 0.74 % |
| a-6 Niveau Lecture : réservé | bureau-1440 | 44 | 14 | 2 + 12 | 1.35 % |
| a-6 Niveau Lecture : réservé | bureau-1280 | 44 | 14 | 2 + 12 | 1.52 % |

**Corrigé dans cette passe :**


**Écarts acceptés :**

- Au téléphone, « Couper… » n'existe pas (lecture seule) : l'écran 2 du téléphone montre la liste des usages.
- Zone « onglets de l’IA » à 6,5 % en 1440 et 15 à 17 % sur l'écran 5 : écart de `SousNavigation` (brique) plus la largeur du message d'échec.
- Voile des dialogues et des feuilles (≈ 80 % de pixels sur les écrans à dialogue, rail et colonne ≈ 98 %) et bordure transparente de `Button` : primitives partagées avec `/app`, écart accepté ([ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) § 3).
- Écart de brique (passe des briques à part, non corrigé ici) : `Button` sm (28,8 px au lieu de 32, rayon 9 au lieu de 7,2), `Select`, `DataTable` (en-têtes graisse 700, 28,8 px, non capitales 11 px ; lignes 36 au lieu de 40), `StatusBadge` et pastilles (10,8 px), `PuceDeFiltre` (28,8 au lieu de 30) à la densité ×0,9 ; trait des icônes (1,5 au lieu de 2) ; `PageDeConsole` (`space-y-6`, fil d'Ariane, H1 du téléphone).
- Écart de coque : zone « colonne » à 0,52–0,55 % (> 0,5 %) — ordre avatar/nom au pied, icône du rail `settings` au lieu de `sliders-horizontal`, boîte active ; `SousNavigation` au téléphone (14 px au lieu de 15, 44 px au lieu de 48). D'où AC-F4 non coché.
- Encre translucide : aucune corrigée ici (TCK-658, accepté d'avance).
- Données : la base de dev n'est pas le jeu de la maquette (noms, comptes, dates) — les écarts de texte qui en viennent sont des absents « des deux côtés », pas des défauts.

**Critères :** AC-F5 coché (le tableau). AC-F6 déjà coché, confirmé : `balayer` 360/768/1024/1280 : débord 0, dépassement 0, aucune coupe. AC-F2/F3 ouverts : les écarts de brique. AC-F4 ouvert : colonne 0,53 %.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 88 conformes · 46 écarts · 5,67 % (avant : 88 · 45 · 5,59 %) ; a-0 téléphone 34 conformes · 18 écarts · 12,37 % (avant : 34 · 12 · 12,01 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`. Au téléphone, les six écarts de plus viennent d'un appariement : le titre masqué remonte le contenu, et la ligne « Rédaction », jusqu'ici absente, est appariée à tort à la barre d'onglets.

### Fidélité (clôture du 2026-12-04)

Relevés du 2026-12-04, tous postérieurs au dernier changement de code de la page (un rapport plus ancien est refusé par le script de tableau), front `localhost:3001`, API `127.0.0.1:8002`. Les états que la base de dev ne montre pas sont obtenus par `--fixtures` (réponse de l'API réécrite dans le navigateur, rien en base, `meta.fixtures.appliquees` vérifié non vide sur chaque relevé) ou, pour les tâches en échec, par trois lignes `failed_jobs` AJOUTÉES sous le verrou `semis` puis retirées (« posés : 3 », « retirés : 3 »). Zones : « ≤ 0,5 partout » quand aucune zone ne dépasse 0,5 %.

Écran 5 : `--bloquer */api/super-admin/ai/*` (toutes les lectures de l'IA ; carte « Liste momentanément indisponible » vérifiée). Écran 2 au téléphone : page seule (« Couper un usage se fait depuis le bureau »).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones |
|---|---|---|---|---|---|
| `console-f13-ia` a-0 · telephone | 34 | 18 | 12 · 20 | 14,59 | ≤ 0,5 partout |
| `console-f13-ia` a-0 · bureau-1440 | 92 | 51 | 15 · 18 | 5,34 | onglets de l’IA 6,51 |
| `console-f13-ia` a-0 · bureau-1280 | 93 | 50 | 15 · 18 | 5,52 | ≤ 0,5 partout |
| `console-f13-ia` a-1 · telephone | 36 | 20 | 8 · 13 | 14,79 | ≤ 0,5 partout |
| `console-f13-ia` a-1 · bureau-1440 | 93 | 71 | 6 · 36 | 10,34 | onglets de l’IA 6,53 |
| `console-f13-ia` a-1 · bureau-1280 | 94 | 70 | 6 · 36 | 9,79 | ≤ 0,5 partout |
| `console-f13-ia` a-2 · telephone | 36 | 20 | 8 · 13 | 14,79 | ≤ 0,5 partout |
| `console-f13-ia` a-2 · bureau-1440 | 94 | 75 | 7 · 40 | 10,78 | onglets de l’IA 8,59 |
| `console-f13-ia` a-2 · bureau-1280 | 95 | 74 | 7 · 40 | 10,3 | onglets de l’IA 6,44 |
| `console-f13-ia` a-3 · telephone | 34 | 16 | 14 · 25 | 15,03 | ≤ 0,5 partout |
| `console-f13-ia` a-3 · bureau-1440 | 92 | 29 | 5 · 42 | 5,3 | onglets de l’IA 6,74 |
| `console-f13-ia` a-3 · bureau-1280 | 93 | 28 | 5 · 34 | 5,54 | ≤ 0,5 partout |
| `console-f13-ia` a-4 · telephone | 34 | 11 | 15 · 15 | 13,69 | ≤ 0,5 partout |
| `console-f13-ia` a-4 · bureau-1440 | 92 | 18 | 10 · 19 | 3,81 | onglets de l’IA 6,5 |
| `console-f13-ia` a-4 · bureau-1280 | 93 | 17 | 10 · 19 | 3,83 | ≤ 0,5 partout |
| `console-f13-ia` a-5 · telephone | 34 | 9 | 2 · 15 | 18,44 | ≤ 0,5 partout |
| `console-f13-ia` a-5 · bureau-1440 | 79 | 25 | 4 · 14 | 12,59 | onglets de l’IA 11,84 |
| `console-f13-ia` a-5 · bureau-1280 | 79 | 25 | 4 · 14 | 12,29 | onglets de l’IA 12,8 |
| `console-f13-ia` a-6 · telephone | 26 | 10 | 2 · 9 | 3,32 | ≤ 0,5 partout |
| `console-f13-ia` a-6 · bureau-1440 | 48 | 10 | 2 · 10 | 1,35 | ≤ 0,5 partout |
| `console-f13-ia` a-6 · bureau-1280 | 48 | 10 | 2 · 10 | 1,52 | ≤ 0,5 partout |

Rapports : `takussan-web/.fidelite/TCK-3078/a-<écran>-<appareil>/`.

**Écarts acceptés, par catégorie :**

- **1 · donnée** : treize usages et quatre fournisseurs du registre de dev (« Copilote du Fil », « Socle », « Résumé d'une conversation », modèles `claude-*-5-5`) ; aucun appel sur la période (Coûts : état vide au lieu de la table par jour).
- **2 · brique partagée** (signalée, non corrigée ici) : trait des icônes lucide 1,5/1,75 contre 2 (portée `/app` de `globals.css`) ; `Button` (marge 12,6 contre 10,8 px, interligne 18,6, bord transparent — ADR-0142) ; `DataTable` (cellules `align-top py-2.5` : lignes des fournisseurs 48–61 px contre 40) ; `ui/Dialog` (voile, dialogue posé plus bas, croix 1,5 en encre douce) ; `LectureIndisponible` (lecture en échec : carte pointillée « … momentanément indisponible » contre carte pleine à pastille et « Réessayer » à icône `rotate-cw`).
- **4 · choix assumé** (Livraison) : source (« Configuration par défaut ») et repli ajoutés sous le rôle et le modèle ; montants en F CFA ; au téléphone, le bandeau sous les onglets.
- **5 · appariement** : la boîte de la maquette est la cellule `td` (40–48 px, filet bas) ; celle du produit, la pastille `StatusBadge` ou le bouton qu'elle contient (« hauteur 40→22/28 », « rayon », « fond »).
- Zone « onglets de l'IA » à 1440 (6,5 à 8,6 %) : la référence gelée à 1440 n'a pas le trait de l'onglet actif, celle à 1280 l'a (même écran : 0,04 %) — défaut de référence signalé, non regelé.

**Défauts corrigés :** `ai/AiRolesPanel.tsx` : nom du rôle en 400 (600 en incohérence), « Changer… » au lieu de « Modifier » (`superAdmin.ia.roles.modifier`), boutons de ligne 28 / 12 px, colonne d'actions 190 px. `ai/AiUsagesPanel.tsx` : table aux marges et filets de la maquette (13 px, `px-3`, filet par cellule), en-têtes 11 px capitales 600, lignes de domaine 32 px, boutons 28 / 12 px. `ai/AiProvidersPanel.tsx` : nom en 600, « Tester la connexion » 28 / 12 px.

**Reste :**

- Bandeau « Usages coupés » : la maquette compte les plafonds atteints (« aucun plafond atteint »), le produit les coupures à la main (« aucun usage coupé », `EnTeteDeLIa.tsx`, `coupes`) — libellé laissé, il dirait faux.
- Coûts : « Du / Au » au lieu de « Période : 7 derniers jours » (`AiDashboardPanel.tsx`). Fournisseurs : « Retirer un modèle… » / « Ajouter la clé… » de la maquette contre « Tester la connexion » (`AiProvidersPanel.tsx`).
- Écran 5 : toutes les lectures de l'IA en échec, le bandeau reste affiché (« Dépense du jour momentanément indisponible », « — ») au-dessus des onglets, là où la maquette ne montre qu'une carte « Momentanément indisponible » (`EnTeteDeLIa.tsx`) — zone « onglets de l'IA » 11,8 à 12,8 %.

Les catégories ci-dessus nomment les écarts relevés, pas leur totalité : les rapports portent 1268 lignes d'écart de page (positions comprises), d'où AC-F2 ouvert.

**Critères (clôture) :** AC-F2 ouvert ; AC-F3 ouvert ; AC-F4 ouvert. AC-F5 : ce tableau. `balayer` 360/768/1024/1280 du 2026-12-04 sur les pages touchées : débord 0, dépassement 0, aucune coupe.

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-0 · bureau-1440 : 51 → 48 écarts, 5,34 → 5,29 % ; a-0 · telephone : 18 → 18 écarts, 14,59 → 17,75 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Famille 13 : même écart accepté que TCK-3076 pour la rangée d'onglets du téléphone (14,59 → 17,75 %). Résorbés : trait des icônes, couleur et taille des onglets du bureau. Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre final — bureau 1440 (f13-ia a-0) rail 0,0 %, colonne 0,06 %, tête de page (titre et sous-titre) 0,0 %, onglets de l’IA 6,52 % ; téléphone (f13-ia a-0) coque · barre d'onglets 0,1 %, coque · en-tête 0,01 %, en-tête du téléphone 0,01 %, barre d'onglets 0,1 %. Zone « onglets de l'IA » à 6,52 % au bureau : rangée de la famille 13, écart accepté par l'ADR-0142. Préexistant (6,51 %). Rapports : `takussan-web/.fidelite/COQUE3/t/fin-TCK-3078-*`.
