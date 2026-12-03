---
id: TCK-3078
title: "Intelligence artificielle, ce qui tourne vraiment : bandeau du jour (dépense en F CFA, usage actif sur un fournisseur sans clé, usages coupés), quatre onglets adressables, usages en français par domaine, couper / retirer / réinitialiser avec récapitulatif"
status: todo
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-03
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

- [ ] Quatre routes, redirection de `/super-admin/ai`, onglets dans l'inventaire.
- [ ] Bandeau du jour ; fonction pure de l'incohérence.
- [ ] Usages en français par domaine (clés de traduction : libellé, domaine, phrase d'effet de la coupure) ; évaluation complète déplacée dans Rôles.
- [ ] Récapitulatifs de Couper, Retirer, Réinitialiser.
- [ ] Références de `console-f13-ia` a=a : celles gelées par TCK-3070.
- [ ] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [ ] AC1 — Jeu de l'audit (rôle « Représentation sémantique » → Voyage AI « Clé absente », usage `radar.embedding` actif) : le bandeau dit « 1 usage actif sur un fournisseur sans clé » et nomme le rôle, le fournisseur et l'usage ; la ligne du rôle est en `warning` ; le point de l'onglet Rôles est allumé. Clé posée (« Prêt ») → la case n'est pas rendue. Une chaîne dont **un** maillon de repli est « Prêt » → pas d'incohérence.
- [ ] AC2 — `/super-admin/ai/costs` rechargé reste sur Coûts ; `/super-admin/ai?x=1` redirige vers `/super-admin/ai/roles?x=1`.
- [ ] AC3 — « Couper… » sur l'extraction du Radar : récapitulatif « Le Radar n'extraira plus les annonces saisies. Les saisies restent en attente. » **avant** tout `PATCH` ; « Retirer… » et « Réinitialiser… » de même. Ablation : court-circuiter le récapitulatif de « Couper » → rouge.
- [ ] AC4 — Montants : « 1 240 F CFA » précède toute valeur en dollars dans le bandeau et l'onglet Usages ; la valeur en dollars n'est que dans l'infobulle.
- [ ] AC5 — Chaque usage affiche un libellé français ; la clé (`radar.embedding`) n'apparaît qu'en petit sous le libellé ; un usage sans traduction rend sa clé (jamais une case vide).
- [ ] AC6 — `viewer` sur `/super-admin/ai/usages` : « Réservé », aucun onglet « Rôles / Usages / … » dans le DOM, zéro lecture de `admin/ai/*`.
- [ ] AC7 — L'évaluation complète se lance depuis Rôles, toujours confirmée, et son rapport s'y affiche ; « Coûts » n'a plus de bouton primaire.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [ ] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3078.json` (modèle de TCK-2684) : les sept écrans de `console-f13-ia` a=a cités plus haut, persona (`super_admin`, `viewer`) et route, état reproduit, rôles des composants, zones identiques (coque, `SousNavigation`), alias ; références de la page **gelées par TCK-3070** (le gel est par page) : les reprendre, ne pas regeler ; si elles manquent, les geler ici.
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1280, les trois cases du bandeau restent sur une ligne ; à 1024 et 768, `scrollWidth − innerWidth = 0` ; à 360, le bandeau passe en pile sans texte coupé.

## Hors périmètre

- Faire voir l'incohérence à la Santé (la sonde `ai_providers` ne regarde que les adresses refusées) : relève de la sonde, pas de cette page ; à écrire dans les notes si le relevé le confirme.
- Vue d'ensemble par usage en une table (approche B écartée).
- Tout delta d'API d'IA.

## Notes d'implémentation

_(à remplir par implementing-specs)_
