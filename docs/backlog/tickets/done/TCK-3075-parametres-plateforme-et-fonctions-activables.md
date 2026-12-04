---
id: TCK-3075
title: "Paramètres › Plateforme et › Fonctions activables : sommaire, une seule barre, avant → après et valeur par défaut ; une phrase par fonction, portée en clair, « Pour vous » séparé de l'état général, rôles en cases et agences en jetons"
status: done
phase: P1
family: full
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
tags: [front, back, console, super-admin, parametres, fonctions-activables, recapitulatif, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Avant d'enregistrer une règle de toute la plateforme (frais de retard, relances, plafonds) ou d'ouvrir une fonction aux agences, le `super_admin` voit **ce qu'il change, pour qui, et ce qui était là avant** ; il se repère dans 27 réglages sans faire défiler 3 300 px ; il essaie une fonction **pour lui seul** sans confondre cet essai avec l'état de tout le monde ([audit 13](../../../qa/audit-ux-2026-11/13-console-plateforme.md) §§ 7-8, chantier F, décisions 7a et 10a).

## Contrat de données

**Re-mesurer chaque affirmation avant d'implémenter** (relevé du 2026-12-03, par lecture).

**Plateforme** — `GET admin/settings`, `PATCH admin/settings` (`PlatformSettingController@bulkUpdate`, déjà sous step-up) ; catalogue `Domain/Settings/EditablePlatformSettings.php`, 27 clés, 7 catégories ; chaque clé porte déjà `default_value` (`types/super-admin.ts:542`) et l'auteur de la dernière modification. L'API reçoit déjà le brouillon entier (`patchPlatformSettings(draft)`) : **aucun delta d'API** ; le front n'envoie que les clés modifiées de **toutes** les sections en un seul `PATCH`.

**Fonctions activables** — `GET admin/feature-flags`, `PATCH admin/feature-flags/{key}`, `POST admin/feature-flags/{key}/override` (tous sous step-up). Mesuré dans `FeatureFlagEvaluator::evaluate()` :

- les segments se cumulent **en « ou »** : un compte est servi s'il a un profil actif d'un des rôles, **ou** un profil actif dans une des agences, **ou** s'il tombe dans le pourcentage (seau par compte, sur **tous** les comptes) ; des segments vides valent « tout le monde » (TCK-1125) ;
- `enabled_for_me` est l'état **évalué** (bascule de session comprise) : il est vrai dès que la fonction est ouverte à tous, d'où le « Vous testez » faux de l'audit ;
- la bascule de session (`setOverride`) vit 1 h en cache (`feature_flag_override:{user}:{key}`) et n'est **pas** rendue par l'index.

**API (petit, prescriptif)** — `GET admin/feature-flags` rend en plus, par fonction :

```
override: true|false|null              // la bascule de session de l'opérateur, null sans bascule
override_expires_at: ISO|null
segments: { roles: [..], agency_ids: [..], rollout_percentage,
            agencies: [ {id, name} ] }  // noms résolus des agences ciblées
```

et `meta.profile_types: [..]` (la liste fermée des rôles ciblables, `profileTypes()`, ≤ 7). Test : `FeatureFlagIndexTest` (bascule de session rendue, agences nommées, liste des rôles).

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-f13-parametres&a=a`, écrans « Plateforme · sommaire, 2 modifications, barre d'enregistrement », « Plateforme · récapitulatif avant → après », « Fonctions activables · en phrases », « Fonctions activables · « Régler… » (rôles, agences, part, résumé) », « Fonctions activables · ouvrir à tout le monde, récapitulatif », « Fonctions activables · aucune », « Lecture en échec », « Niveau Lecture : réservé (les trois onglets) » ; dans la coque de `?p=console-coque&a=c` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- Page dans `PageDeConsole`, H1 « Paramètres », `SousNavigation` Plateforme · Fonctions activables · Intégrations (l'onglet Intégrations est à TCK-3076).
- **Plateforme** : **sommaire collant** à gauche (sept catégories, ancres, compteur de modifications par catégorie) ; sections à droite ; chaque clé : libellé, phrase, champ, bornes ; quand la valeur diffère du défaut : « par défaut : 480 » et « Revenir au défaut » ; « Modifié par … le … » gardé. **Une barre collante** en bas, visible dès la première modification : « N modifications · Annuler · Vérifier et enregistrer… » → `RecapitulatifDuGeste` (TCK-3070) avec une ligne `AvantApres` par clé et sa phrase d'effet (« Les relances partiront à J+3, J+7, J+15 pour toutes les agences qui n'ont pas leur propre réglage »), verbe « Enregistrer N modifications ». Le bandeau « paramètres marqués comme sensibles… » disparaît ; la clé ou la section qui exige un redémarrage porte sa propre mention. **Garde de sortie** : quitter la page (lien de la console ou `beforeunload`) avec des modifications non enregistrées demande confirmation.
- **Fonctions activables** : table Fonction (libellé et phrase traduits par clé, la clé technique en petit) · Ouverte à · Pour vous · « Régler… » ; « Ouverte à » en phrase : « Personne », « Tout le monde », ou la **somme** des segments (voir exception) ; « Pour vous » : « Essayer pour moi » / « Vous l'essayez (encore 45 min) · Arrêter » selon `override`, jamais selon `enabled_for_me`. Dialogue « Régler » : interrupteur général, rôles en **cases** (libellés traduits de `meta.profile_types`), agences en **jetons** (sélecteur `AgencyCombobox`), part en curseur 0-100 %, et un **résumé** qui se met à jour ; puis `RecapitulatifDuGeste` (« Ouvrir « Filigrane sur les photos » à toutes les agences ? »).
- Téléphone : **lisible** (aucun réglage au téléphone) — valeurs en lecture, pas de barre, pas de « Régler… » ni « Essayer pour moi ».
- Vocabulaire : « Paramètres » (jamais « Paramètres plateforme »), « Fonctions activables » (jamais « Feature flags », « rollout », « override », « segment », « Global »). `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement ; `<title>` « Paramètres · Console Takussan », « Fonctions activables · Console Takussan ».

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| « Ouverte à : 30 % des agents · Dakar Immo, Thiès Properties » | « Les agents · les comptes de Dakar Immo et Thiès Properties · 30 % des autres comptes » (segments joints par « · », lus « ou ») | donnée : `evaluate()` cumule les segments en « ou » et le pourcentage porte sur tous les comptes ; la phrase de la maquette se lit comme une intersection, ce qui ferait croire la fonction plus fermée qu'elle n'est. **Tranché à la rédaction** |
| Réglages et fonctions de la maquette | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **La phrase de portée dit ce que l'API fait** : elle est calculée par une fonction pure, testée contre `evaluate()` sur les mêmes segments.
- **Un seul enregistrement** pour la page Plateforme ; rien ne part sans le récapitulatif.
- **Le geste avant le lien** : `viewer`/`support` ont l'état « Réservé » (les trois onglets) sans aucune lecture.
- **Pas de régression** (« à garder », audit §§ 7-8) : ordre des sept catégories, section sans clé masquée ; libellés et phrases traduits (TCK-600), options traduites (TCK-2525) ; XOF toujours coché et non décochable ; décimal vide = « aucun plafond », virgule acceptée (ADR-0135) ; liste d'entiers « 3, 7, 15 » ; équivalent F CFA du plafond d'IA (TCK-2979) ; validations avant envoi ; rejeu après la preuve (TCK-1203) ; « Enregistré » après succès ; erreur dans le récapitulatif ; les agences ciblées déjà posées sont renvoyées telles quelles (TCK-1125) ; clé de fonction cliquable au téléphone remplacée par une ligne lisible ; état vide « Aucune fonction activable… ».
- Retirer `platform-settings.tsx` et `feature-flags.tsx` de la liste d'exceptions de `briques/__tests__/gestes-des-ecritures.test.ts` (TCK-3037) et leurs lignes « en attente » de la garde de TCK-3070.

## Delta à produire

- [x] API : `override`, `override_expires_at`, `segments.agencies`, `meta.profile_types` ; test.
- [x] `platform-settings.tsx` refait : sommaire, barre unique, défaut et « Revenir au défaut », récapitulatif, garde de sortie.
- [x] `feature-flags.tsx` refait : phrases, « Ouverte à », « Pour vous », dialogue à cases et jetons, résumé, récapitulatif.
- [x] Clés de traduction des fonctions (libellé et phrase) et des rôles.
- [x] Références gelées des écrans cités de `console-f13-parametres` a=a et entrée dans `references/retenues.json` (le gel est par page : **ce ticket gèle `console-f13-parametres`** pour lui et pour TCK-3076).
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — Modifier « Frais de retard » (Location) et « Durée d'une session » (Limites techniques) : la barre dit « 2 modifications », le sommaire porte « 1 » sur deux catégories ; « Vérifier et enregistrer… » → deux lignes « avant → après » ; confirmer → **un seul** `PATCH admin/settings` contenant **ces deux clés seulement**.
- [x] AC2 — Une clé modifiée affiche « par défaut : <valeur> » ; « Revenir au défaut » met le brouillon à `default_value` (et compte une modification si la valeur enregistrée diffère).
- [x] AC3 — Avec une modification non enregistrée, cliquer une entrée de la colonne ouvre une confirmation ; « Rester » ne navigue pas.
- [x] AC4 — **Portée** : pour `{roles: [agent], agency_ids: [Dakar Immo], rollout_percentage: 30}`, la phrase nomme les trois segments séparément et **ne contient pas** « 30 % des agents » ; un test croise la phrase avec `evaluate()` sur trois comptes (un agent hors Dakar Immo, un compte de Dakar Immo non agent, un compte hors des deux dans le seau) — tous servis. Ablation : une phrase qui écrirait l'intersection rougit.
- [x] AC5 — « Pour vous » : fonction ouverte à tous, `override: null` → « Essayer pour moi » n'est **pas** rendu comme « Vous l'essayez » (le défaut de l'audit) ; `override: true` → « Vous l'essayez » et « Arrêter », qui envoie `enabled: false`.
- [x] AC6 — Dialogue « Régler » : cocher « Administrateur d'agence » et « Agent », ajouter une agence, glisser à 30 % → le `PATCH` porte `roles: [agency_admin, agent]`, `agency_ids: [id]`, `rollout_percentage: 30` ; une agence déjà ciblée s'affiche en jeton **nommé** et part dans le `PATCH`.
- [x] AC7 — Ouvrir une fonction à tous : récapitulatif « … à toutes les agences » avant tout `PATCH`.
- [x] AC8 — À 390 : aucun champ de saisie, ni barre, ni « Régler… », ni « Essayer pour moi » dans le DOM.
- [x] AC9 — `viewer` sur `/super-admin/settings` et `/super-admin/feature-flags` : « Réservé », zéro lecture.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3075.json` (modèle de TCK-2684) : les huit écrans de `console-f13-parametres` a=a cités plus haut, persona (`super_admin`, `viewer`) et route, état reproduit, rôles des composants, zones identiques (coque, `SousNavigation`), alias ; références **gelées par ce ticket**.
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1280, sommaire et sections côte à côte, la barre collante ne masque aucun champ (marge basse) ; à 1024 et 768, `scrollWidth − innerWidth = 0` ; à 360, aucune valeur coupée.

## Hors périmètre

- Intégrations (TCK-3076).
- Ajouter ou retirer une clé du catalogue des réglages ; une catégorie par sous-onglet (approche c écartée).
- Changer la sémantique des segments (« ou » → « et ») : décision de produit, pas de console.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **API** : `GET admin/feature-flags` rend `override`, `override_expires_at` (échéance sous sa propre clé de cache), `segments` de forme fixe avec `agencies` nommées (un seul `whereIn`), `global_only` (`Flag::readWithoutUser()`) et `meta.profile_types` (`FeatureFlagEvaluator::PROFILE_TYPES`). `FeatureFlagIndexTest` (8 cas) et `DateInventoryByValueTest` verts.
- **Portée** : `portee-des-fonctions.ts` (fonction pure) ; `takussan-api/tests/fixtures/portee-des-fonctions.json` est lu par `FeatureFlagIndexTest` (contre `evaluate()`) ET par `portee-des-fonctions.test.ts`. Ablation : lecture en « et » → 2 rouges.
- **Front** : pages serveur (`garderPageDeConsole`, `generateMetadata`) ; `PageDesParametres` (sommaire, barre unique, défaut, récapitulatif, garde de sortie par `useGardeDeSortie` réemployée) ; `PageDesFonctionsActivables` (phrases, « Pour vous », « Régler » à cases, jetons et curseur, récapitulatif). `AgencyCombobox` gagne `surChoix`.
- **Tests** : `settings/__tests__/parametres.test.tsx` (13) et `feature-flags/__tests__/page.test.tsx` (12) remplacent 5 fichiers. Ablations : « Pour vous » sur `enabled_for_me` → 2 rouges ; envoi du brouillon entier → 4 rouges ; garde de page retirée → 1 rouge par page.
- **Gel** : `console-f13-parametres` a=a, 11 écrans × 3 appareils (pour ce ticket et TCK-3076) ; fiche `fidelite/TCK-3075.json`.
- **Écarts assumés** : `media_watermark` et `radar_mandate` sont lues sans compte, donc ni ciblage ni « Essayer pour moi » (un segment les fermerait pour tous) ; l'aide « Sans agence choisie, la fonction vaut pour toutes » de la maquette est fausse contre `evaluate()`, remplacée ; bornes dans la phrase de chaque clé (l'API n'en sert pas) ; phrase d'effet propre à trois clés, la phrase de la clé ailleurs.
- **Non fait** : comparaisons au pixel AC-F2 à F5 (captures 1440, 1280 et 390 relevées, `scrollWidth − innerWidth = 0` ; 1024 et 768 non mesurés).

### Fidélité (passe du 2026-12-03)

Relevé `releve` + `compare` sur `console-f13-…` a=a, persona du ticket, `FIDELITE_BASE_MAQUETTES=http://localhost:3001` ; rapports dans `takussan-web/.fidelite/TCK-3075/` (`cote-a-cote.png`, `rapport.json` par écran × appareil).

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels |
|---|---|---|---|---|---|
| a-0 Plateforme · sommaire, 2 modifications, barre d’enregistrement | telephone | 31 | 13 | 6 + 10 | 10.44 % |
| a-0 Plateforme · sommaire, 2 modifications, barre d’enregistrement | bureau-1440 | 61 | 27 | 16 + 28 | 6.7 % |
| a-0 Plateforme · sommaire, 2 modifications, barre d’enregistrement | bureau-1280 | 61 | 27 | 15 + 27 | 7 % |
| a-1 Plateforme · récapitulatif avant → après | telephone | 31 | 13 | 6 + 10 | 10.44 % |
| a-1 Plateforme · récapitulatif avant → après | bureau-1440 | 61 | 34 | 18 + 38 | 81.74 % |
| a-1 Plateforme · récapitulatif avant → après | bureau-1280 | 61 | 34 | 17 + 37 | 79.74 % |
| a-2 Fonctions activables · en phrases | telephone | 31 | 17 | 0 + 5 | 7.96 % |
| a-2 Fonctions activables · en phrases | bureau-1440 | 61 | 29 | 17 + 12 | 2.92 % |
| a-2 Fonctions activables · en phrases | bureau-1280 | 61 | 29 | 17 + 12 | 3.13 % |
| a-3 Fonctions activables · « Régler… » (rôles, agences, part, résumé) | telephone | 31 | 17 | 0 + 5 | 7.96 % |
| a-3 Fonctions activables · « Régler… » (rôles, agences, part, résumé) | bureau-1440 | 61 | 47 | 21 + 25 | 78.98 % |
| a-3 Fonctions activables · « Régler… » (rôles, agences, part, résumé) | bureau-1280 | 61 | 47 | 21 + 25 | 76.57 % |
| a-4 Fonctions activables · ouvrir à tout le monde, récapitulatif | telephone | 31 | 17 | 0 + 5 | 7.96 % |
| a-4 Fonctions activables · ouvrir à tout le monde, récapitulatif | bureau-1440 | 62 | 37 | 18 + 19 | 87.62 % |
| a-4 Fonctions activables · ouvrir à tout le monde, récapitulatif | bureau-1280 | 62 | 37 | 18 + 19 | 86.25 % |
| a-7 Fonctions activables · aucune | telephone | — | — | — | non relevé : aucune fonction activable : le catalogue est défini en code, jamais vide en dev |
| a-7 Fonctions activables · aucune | bureau-1440 | — | — | — | non relevé : aucune fonction activable : le catalogue est défini en code, jamais vide en dev |
| a-7 Fonctions activables · aucune | bureau-1280 | — | — | — | non relevé : aucune fonction activable : le catalogue est défini en code, jamais vide en dev |
| a-9 Lecture en échec | telephone | 31 | 10 | 1 + 4 | 17.03 % |
| a-9 Lecture en échec | bureau-1440 | 61 | 15 | 3 + 6 | 13.75 % |
| a-9 Lecture en échec | bureau-1280 | 61 | 15 | 3 + 6 | 13.22 % |
| a-10 Niveau Lecture : réservé (les trois onglets) | telephone | 26 | 5 | 1 + 7 | 0.67 % |
| a-10 Niveau Lecture : réservé (les trois onglets) | bureau-1440 | 34 | 11 | 2 + 7 | 1.33 % |
| a-10 Niveau Lecture : réservé (les trois onglets) | bureau-1280 | 34 | 11 | 2 + 7 | 1.5 % |

**Corrigé dans cette passe :**


**Écarts acceptés :**

- Écart de brique : en-têtes de `DataTable` (« Fonction », « Ouverte à », « Pour vous » : 10,8 px graisse 500 non capitales au lieu de 11 px 600 capitales) ; boutons sm « Essayer pour moi » et « Régler… » (13 px au lieu de 12, 28,8 de haut).
- Au téléphone, paramètres et fonctions en lecture seule : ni barre d'enregistrement ni « Régler… » — les écrans 0, 1, 3 et 4 du téléphone montrent la page en lecture.
- Valeurs posées par le perturbateur (pénalité 3 %, relances 3, 7, 15, 30 ; portée : un rôle, Dakar Immo, 30 %) et non enregistrées : aucune écriture en base.
- Voile des dialogues et des feuilles (≈ 80 % de pixels sur les écrans à dialogue, rail et colonne ≈ 98 %) et bordure transparente de `Button` : primitives partagées avec `/app`, écart accepté ([ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) § 3).
- Écart de brique (passe des briques à part, non corrigé ici) : `Button` sm (28,8 px au lieu de 32, rayon 9 au lieu de 7,2), `Select`, `DataTable` (en-têtes graisse 700, 28,8 px, non capitales 11 px ; lignes 36 au lieu de 40), `StatusBadge` et pastilles (10,8 px), `PuceDeFiltre` (28,8 au lieu de 30) à la densité ×0,9 ; trait des icônes (1,5 au lieu de 2) ; `PageDeConsole` (`space-y-6`, fil d'Ariane, H1 du téléphone).
- Écart de coque : zone « colonne » à 0,52–0,55 % (> 0,5 %) — ordre avatar/nom au pied, icône du rail `settings` au lieu de `sliders-horizontal`, boîte active ; `SousNavigation` au téléphone (14 px au lieu de 15, 44 px au lieu de 48). D'où AC-F4 non coché.
- Encre translucide : aucune corrigée ici (TCK-658, accepté d'avance).
- Données : la base de dev n'est pas le jeu de la maquette (noms, comptes, dates) — les écarts de texte qui en viennent sont des absents « des deux côtés », pas des défauts.

**Critères :** AC-F5 coché (le tableau). AC-F6 ouvert : `balayer` 360/768/1024/1280 : débord 0, dépassement 0, aucune coupe, mais le relevé ne prouve pas que la barre collante laisse le dernier champ visible à 1280. AC-F2/F3 ouverts : les écarts de brique. AC-F4 ouvert : colonne 0,53 %, onglets 4,1 % sur l'écran 10.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 62 conformes · 23 écarts · 7,27 % (avant : 61 · 27 · 6,7 %) ; a-0 téléphone 31 conformes · 13 écarts · 10,51 % (avant : 31 · 13 · 10,44 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevés du 2026-12-04, tous postérieurs au dernier changement de code de la page (un rapport plus ancien est refusé par le script de tableau), front `localhost:3001`, API `127.0.0.1:8002`. Les états que la base de dev ne montre pas sont obtenus par `--fixtures` (réponse de l'API réécrite dans le navigateur, rien en base, `meta.fixtures.appliquees` vérifié non vide sur chaque relevé) ou, pour les tâches en échec, par trois lignes `failed_jobs` AJOUTÉES sous le verrou `semis` puis retirées (« posés : 3 », « retirés : 3 »). Zones : « ≤ 0,5 partout » quand aucune zone ne dépasse 0,5 %.

Écran 7 : `--fixtures ff-vide.json` (catalogue vide). Écrans 0, 1, 3, 4 au téléphone : page seule, la maquette y dit « Les réglages se modifient depuis le bureau ». États atteints vérifiés (`barre : 2 modifications`, `recap`, agence « Dakar Immo » choisie, récapitulatif « Ouvrir … à toutes les agences ? »).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones |
|---|---|---|---|---|---|
| `console-f13-parametres` a-0 · telephone | 31 | 13 | 6 · 11 | 10,7 | ≤ 0,5 partout |
| `console-f13-parametres` a-0 · bureau-1440 | 64 | 24 | 16 · 26 | 6,62 | ≤ 0,5 partout |
| `console-f13-parametres` a-0 · bureau-1280 | 64 | 24 | 15 · 26 | 7,12 | ≤ 0,5 partout |
| `console-f13-parametres` a-1 · telephone | 31 | 13 | 6 · 11 | 10,7 | ≤ 0,5 partout |
| `console-f13-parametres` a-1 · bureau-1440 | 64 | 31 | 18 · 31 | 7,12 | onglets (SousNavigation, TCK-3037) 5,44 |
| `console-f13-parametres` a-1 · bureau-1280 | 64 | 31 | 17 · 31 | 7,73 | onglets (SousNavigation, TCK-3037) 5,52 |
| `console-f13-parametres` a-2 · telephone | 31 | 17 | 0 · 4 | 7,41 | ≤ 0,5 partout |
| `console-f13-parametres` a-2 · bureau-1440 | 65 | 26 | 16 · 7 | 2,31 | ≤ 0,5 partout |
| `console-f13-parametres` a-2 · bureau-1280 | 65 | 26 | 16 · 7 | 2,67 | ≤ 0,5 partout |
| `console-f13-parametres` a-3 · telephone | 31 | 17 | 0 · 4 | 7,41 | ≤ 0,5 partout |
| `console-f13-parametres` a-3 · bureau-1440 | 65 | 43 | 21 · 20 | 15,27 | tête de page (titre et sous-titre) 24,46 ; onglets (SousNavigation, TCK-3037) 24,81 |
| `console-f13-parametres` a-3 · bureau-1280 | 65 | 43 | 21 · 20 | 16,8 | tête de page (titre et sous-titre) 28,93 ; onglets (SousNavigation, TCK-3037) 25,56 |
| `console-f13-parametres` a-4 · telephone | 31 | 17 | 0 · 4 | 7,41 | ≤ 0,5 partout |
| `console-f13-parametres` a-4 · bureau-1440 | 66 | 33 | 18 · 12 | 3,56 | ≤ 0,5 partout |
| `console-f13-parametres` a-4 · bureau-1280 | 66 | 33 | 18 · 12 | 3,86 | ≤ 0,5 partout |
| `console-f13-parametres` a-7 · telephone | 31 | 7 | 10 · 4 | 6,39 | ≤ 0,5 partout |
| `console-f13-parametres` a-7 · bureau-1440 | 63 | 12 | 2 · 3 | 0,81 | ≤ 0,5 partout |
| `console-f13-parametres` a-7 · bureau-1280 | 63 | 12 | 2 · 3 | 0,89 | ≤ 0,5 partout |
| `console-f13-parametres` a-9 · telephone | 31 | 10 | 1 · 3 | 20,48 | ≤ 0,5 partout |
| `console-f13-parametres` a-9 · bureau-1440 | 63 | 13 | 3 · 4 | 13,97 | ≤ 0,5 partout |
| `console-f13-parametres` a-9 · bureau-1280 | 63 | 13 | 3 · 4 | 13,43 | ≤ 0,5 partout |
| `console-f13-parametres` a-10 · telephone | 23 | 8 | 1 · 6 | 3,26 | ≤ 0,5 partout |
| `console-f13-parametres` a-10 · bureau-1440 | 36 | 9 | 2 · 5 | 1,33 | onglets (SousNavigation, TCK-3037) 4,11 |
| `console-f13-parametres` a-10 · bureau-1280 | 36 | 9 | 2 · 5 | 1,5 | onglets (SousNavigation, TCK-3037) 4,12 |

Rapports : `takussan-web/.fidelite/TCK-3075/a-<écran>-<appareil>/`.

**Écarts acceptés, par catégorie :**

- **1 · donnée** : fonctions du catalogue de dev (« Espace créé à la publication » réglé au lieu de « Mandat du Radar », phrases des clés).
- **2 · brique partagée** (signalée, non corrigée ici) : trait des icônes lucide 1,5/1,75 contre 2 (portée `/app` de `globals.css`) ; `Button` (marge 12,6 contre 10,8 px, interligne 18,6, bord transparent — ADR-0142) ; `SousNavigation` (onglets du téléphone 14/44 contre 15/48) ; `ui/Dialog` (voile, dialogue posé plus bas, croix 1,5 en encre douce) ; `LectureIndisponible` (lecture en échec : carte pointillée « … momentanément indisponible » contre carte pleine à pastille et « Réessayer » à icône `rotate-cw`) ; zone « onglets » 4,1 à 5,5 % (écrans 1 et 10).
- **4 · choix assumé** (Livraison) : `media_watermark` et `radar_mandate` sans ciblage ni « Essayer pour moi », d'où « Toute la plateforme à la fois » au lieu de « Active » / « Essayer pour moi » / icônes `flask-conical` et `check` ; aide « Sans agence choisie… » remplacée.
- **5 · appariement** : la boîte de la maquette est la cellule `td` (40–48 px, filet bas) ; celle du produit, la pastille `StatusBadge` ou le bouton qu'elle contient (« hauteur 40→22/28 », « rayon », « fond »).

**Défauts corrigés :** `feature-flags.tsx` : boutons de ligne « Régler… » et « Essayer pour moi » 28 px / 12 px (étaient 32 / 13), icône 12 px ; phrase de la fonction en 12 px ; colonne « Pour vous » 160 px.

**Reste :**

- « Régler… » : « Ouverte » en case à cocher au lieu de l'interrupteur de la maquette (`feature-flags.tsx`) ; zones « tête de page » 24–29 % et « onglets » 25 % (dialogue plus bas et voile, `ui/Dialog`).
- Plateforme, écrans 0 et 1 : la barre dit « 2 modifications », mais ni « Modifié, non enregistré · avant : », ni « Revenir au défaut » (icône `undo-2`), ni les unités « Mo », « min », « jours » ne sont dans la fenêtre relevée (`platform-settings.tsx` porte `modifieAvant` et `revenirAuDefaut`) ; les clés modifiées par le relevé ne sont pas celles de la maquette (« Pénalité de retard d'un bail neuf », « Plafond de révision du loyer »).

Les catégories ci-dessus nomment les écarts relevés, pas leur totalité : les rapports portent 1042 lignes d'écart de page (positions comprises), d'où AC-F2 ouvert.

**Critères (clôture) :** AC-F2 ouvert ; AC-F3 ouvert ; AC-F4 ouvert. AC-F5 : ce tableau. `balayer` 360/768/1024/1280 du 2026-12-04 sur les pages touchées : débord 0, dépassement 0, aucune coupe. AC-F6 reste ouvert : le relevé ne prouve pas que la barre collante laisse le dernier champ visible.

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-0 · telephone : 13 → 13 écarts, 10,7 → 10,14 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Téléphone seul (le bureau de l'écran 0 demande un état semé) : inchangé à un écart près. Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre final — bureau 1440 (f13-parametres a-0) rail 0,0 %, colonne 0,06 %, tête de page (titre et sous-titre) 0,0 %, onglets (SousNavigation, TCK-3037) 0,47 % ; téléphone (f13-parametres a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,1 %. Zone « onglets » au bureau : 0,19 → 0,47 %, à cause du trait de l'onglet courant, désormais visible au bureau. La maquette et le produit d'avant l'effaçaient (rognage sur une hauteur fractionnaire, ADR-0142, « La coque gelée »). Rapports : `takussan-web/.fidelite/COQUE3/t/fin-TCK-3075-*`.
