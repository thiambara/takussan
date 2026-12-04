---
id: TCK-3065
title: "Radar · Annonces au pixel : ouverture sur « À relire » (la plus ancienne d'abord), parcours complet en compteurs, colonne Annonceur, recherche et filtres dans l'adresse, file des sources disparues, coût de l'IA en F CFA"
status: done
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3064]
blocks: [TCK-3066, TCK-3067, TCK-3068]
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
tags: [front, console, super-admin, radar, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le matin, le `support` arrive **sur sa file de relecture**, la plus ancienne en tête, voit tout le parcours d'un coup d'œil (de « À relire » à « Publiées »), retrouve n'importe quelle annonce par son titre, son quartier ou un numéro, et revient d'une fiche **sans perdre son filtre** ([audit 12](../../../qa/audit-ux-2026-11/12-console-radar.md), chantier **C**, décisions **4a** et **6a**).

## Contrat de données

**Lit** : `GET /api/admin/radar/dashboard` (compteurs, coût de l'IA, `source_gone_online`) ; `GET /api/admin/radar/listings?filter[stage]=…&filter[search]=…&filter[source_site]=…&filter[target_id]=…&filter[discovered_by_run_id]=…&sort=created_at|-created_at&include=advertiser&page=…` avec `fields[radar_listings]` limités aux colonnes ; `filter[source_gone]=1` pour la file des sources disparues (TCK-3064) ; `GET targets?fields[radar_targets]=id,name` pour le filtre Cible. **Produit** : la saisie rapide d'aujourd'hui (`POST listings`), inchangée.

**Adresse** : `?stage=<étape>|source_gone|all&q=…&site=…&target=…&run=…&page=…` (`run` = `filter[discovered_by_run_id]`, le lien « Nouvelles : 6 › » d'un passage de la collecte, TCK-3067 : il ouvre « Toutes les étapes » filtrée sur ce passage, avec une puce « Passage du … ✕ »). **Sans `stage`, la page ouvre sur `extracted` (« À relire »), triée `created_at` croissant** (décision 4a ; c'est l'ordre de « suivante », `useGestesFiche.ts:125`) ; « Toutes les étapes » garde le tri d'aujourd'hui (la plus récente d'abord). Le lien d'une ligne vers la fiche porte l'adresse de la file (`?from=` ou équivalent) pour le « Retour » de TCK-3066.

**Gestes** : page sous `platform.radar.operate` ; `support` et `super_admin` voient la même page et les mêmes gestes.

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-f12-annonces&a=a`, écrans « À relire (support) », « À relire (super-admin, identique) », « Toutes les étapes », « Saisie rapide ouverte », « Sources disparues (6a) », « Vide », « Chargement », « Erreur de lecture », « Réservé (niveau Lecture) », « Téléphone (support, lisible) » ; fichiers `…/pages/console/f12-annonces.tsx`, `f12-donnees.ts`, `f12-pieces.tsx` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- Dans `PageDeConsole` ; titre « Annonces », « + Saisir des annonces » ; **plus de `RadarNav`** au-dessus du titre (colonne, décision 2a).
- **Compteurs-filtres** (`aria-pressed`) : À relire › À contacter › Contactées › Accord reçu › Publiées, puis Échouées, **Sources disparues** (ton d'alerte), **Extraction en attente** (plus « En attente », qui a un autre sens dans Annonceurs).
- Filtres « Site » et « Cible », recherche « Titre, quartier ou numéro », compte de résultats, « Réinitialiser ».
- Table (lignes de 40 px) : Titre extrait (→ fiche) et quartier · **Annonceur** (nom et nombre d'annonces, → sa fiche) · Prix · Site · Saisie ; Motif et Étape comme aujourd'hui quand la file les demande.
- **Sources disparues** : phrase « L'annonce d'origine a disparu de son site : le bien est peut-être loué ou vendu, et il est encore en ligne sur Takussan. », lignes (bien, source · disparue le …) et « Vérifier le bien › ». **Tranché à la rédaction** : « Vérifier le bien › » ouvre la **fiche publique** du bien (nouvel onglet) à tous les niveaux qui voient la page — la console n'a pas de fiche de bien, et sa liste des biens est réservée au `super_admin` (inventaire) : jamais un lien vers un refus.
- **Pied** : « Coût de l'IA aujourd'hui : 0 F CFA sur 2 000 F CFA », montant converti par `usd_to_xof`, le dollar en infobulle ; rouge au plafond.
- **Colonne** : l'entrée « Annonces » porte le compte « À relire ».
- **Téléphone** : compteurs en rangée défilante, liste en cartes (titre, prix, étape), « Saisir des annonces » en bouton plein bas d'écran.
- Textes `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Destination de « Vérifier le bien › » (non dessinée) | fiche publique, nouvel onglet | aucune page console de bien ouverte au `support` (geste avant le lien) |
| Annonces, montants de la maquette | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Le geste avant le lien**, trois niveaux : `support` et `super_admin` identiques ; `viewer` : « Réservé » (TCK-3037) **sans aucune requête** du Radar (le comportement de `RadarConsole.tsx:26` se garde) ; aucun lien de la page ne mène à une page dont le geste manque (assertion par l'inventaire).
- **Pas de régression** (inventaire « à garder » du § 1 de l'audit) : `<title>` « Radar » → « Annonces · Console Takussan » ; les 40 motifs traduits et « Essayez le texte ou les captures. » ; « Sans titre extrait », « · à rattacher » ; lien externe vers la source et type de saisie ; relecture automatique tant qu'une extraction tourne, arrêt seul ensuite ; vides « Aucune annonce pour l'instant… » et « Aucune annonce à cette étape » ; erreur des compteurs avec « Réessayer » (désormais grise, TCK-3037) ; **saisie rapide** entière (trois onglets, bornes 20 URL / 10 images / 8 Mo / 24 Mo, « Dernier envoi », « déjà saisie : extraction relancée », formulaire qui se vide et reste ouvert).

## Delta à produire

- [x] `RadarConsole`, `BandeauDuRadar`, `RadarWorkList` refaits ; état dans l'adresse (`useSearchParams`) ; ouverture sur « À relire » croissant.
- [x] Colonne Annonceur, recherche, filtres Site et Cible ; file des sources disparues ; coût en F CFA.
- [x] Pastille « À relire » de la colonne.
- [x] Références gelées de `console-f12-annonces` a=a et fiche de fidélité.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — Sans paramètre : la requête de liste porte `filter[stage]=extracted` et `sort=created_at` ; la première ligne est la plus ancienne « À relire ». Ablation : ouvrir sur « toutes » → rouge.
- [x] AC2 — Filtrer « Échouées », page 2, ouvrir une fiche, revenir : « Échouées », page 2 rétablies ; l'adresse `?stage=extraction_failed&page=2` ouverte dans un nouvel onglet rend la même liste.
- [x] AC3 — Le bandeau rend les cinq étapes du parcours, Échouées, Sources disparues (`source_gone_online`) et Extraction en attente ; le mot « En attente » seul n'apparaît plus sur la page.
- [x] AC4 — Recherche « ouakam » : la requête porte `filter[search]=ouakam` (le filtre n'est jamais appliqué côté client).
- [x] AC5 — Sources disparues : « Vérifier le bien › » a pour `href` `/properties/{slug}` du bien (comme `RadarMatchesPanel`) ; aucun `href` vers `/super-admin/properties` pour le `support`.
- [x] AC6 — Coût : `spent_today_usd = 1.5`, `usd_to_xof = 600` → « 900 F CFA » ; l'infobulle porte « $1.50 ».
- [x] AC7 — `viewer` : « Réservé », aucune requête `radar/*` ; ablation : monter `RadarConsole` avant la garde de page → le double de l'API reçoit `GET radar/dashboard` → rouge.
- [x] AC8 — Non-régression : `__tests__/RadarIntakeSheet.test.tsx` et `__tests__/BandeauDuRadar.tck-2461.test.tsx` gardés sans être affaiblis (le second réécrit pour le parcours complet) ; la relecture automatique pendant une extraction, son arrêt seul, et les motifs traduits (dont « Essayez le texte ou les captures. ») couverts par un test neuf nommé dans la PR (aucun test de `RadarWorkList` n'existe au 2026-12-03).

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3065.json` : les dix écrans cités, persona et route, état reproduit, rôles des composants de données, zones identiques (coque), alias ; références gelées par ce ticket.
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, la table et sa colonne Annonceur tiennent sans défilement horizontal (titres tronqués) ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- La fiche d'une annonce : TCK-3066.
- Liste et fiche côte à côte, ou Kanban (approches B et C, écartées).
- Un acquittement des sources disparues (TCK-3064, tranché).

## Notes d'implémentation

_(à remplir par implementing-specs)_

> **Relevé de TCK-3064 (2026-12-03, ajout de la session)** : l'entonnoir des cibles et le rendement par site ne reviennent que sur demande — `include=funnel` (`GET admin/radar/targets`) et `include=yield` (`GET admin/radar/crawl/sources`). Les sources disparues : `filter[source_gone]=1` sur `GET admin/radar/listings`.

## Livraison

- Adresse : `radar/annonces/vue.ts` (lecture, écriture, `hrefDeLaFicheAnnonce(id, vue)` → `?from=<requête>`, `vueDepuisLaFiche()` pour le « Retour » de TCK-3066, `hrefDesAnnonces({ filtre: 'all', passage })` pour TCK-3067). Sans `stage` : `extracted`, `sort=created_at` ; « Toutes » `-created_at` ; sources disparues `-source_gone_at`.
- `RadarConsole` dans `PageDeConsole` (plus de `NavigationDuRadar`), `BandeauDuRadar` à huit cases `aria-pressed`, `RadarWorkList` : Étape/Site/Cible/recherche dans l'adresse et à l'API, puce « Passage n° … ✕ », colonne Annonceur (nom, nombre, → sa fiche), file des sources disparues (« Vérifier le bien › » → `/properties/{slug}`, nouvel onglet), pied du coût en F CFA (dollar en infobulle, rouge au plafond), cartes et bouton plein au téléphone. Relecture : sur le signal de la liste OU des compteurs (« À relire » ne montre aucune extraction).
- Colonne : « Annonces » porte « À relire » (`stages.extracted`), « Annonceurs » les relances dues, une seule lecture (`COMPTE_DU_RADAR` remplace le `select` partagé qui s'écrasait).
- Preuves : `radar/__tests__/page.test.tsx` réécrit au harnais (23 tests, VRAIE garde de page ; il porte les motifs, l'attente, « Essayez le texte ou les captures. », la relecture et son arrêt sur la file par défaut), `BandeauDuRadar.tck-2461.test.tsx` réécrit (parcours complet), `RadarIntakeSheet.test.tsx` inchangé vert, `layout/__tests__/radar-annonces-dans-la-coque.tck-3065.test.tsx` neuf. Ablations (contenu restauré vérifié) : ouverture sur « all » → 2 rouges ; `RadarConsole` monté avant la garde → 1 rouge ; lien de bien vers `/super-admin/properties` → 1 rouge ; signal des compteurs retiré → 3 rouges.
- **Écart** : la garde cliente de `RadarConsole` est RETIRÉE — la garde serveur (et celle de la coque) la précède ; gardée, l'ablation d'AC7 restait verte. Le bloc « Annonceurs » de l'ancien test (pastille de `NavigationDuRadar`) vit dans les tests de la coque.
- **Écarts de maquette** : bouton du téléphone « Saisir des annonces » (ticket) et non « Coller une annonce » ; « publié le … » absent (l'API ne le rend pas) ; puce « Passage n° 12 » (la date du passage n'est pas lue) ; tri des sources disparues « Disparition la plus récente d'abord » (défaut de l'API) ; panne et vide par les briques de la console.
- Fidélité : fiche `fidelite/TCK-3065.json`, base de dev semée (`scratchpad/t3065/seed.php`). Références gelées : 24 sur 28 (4 restants, 1 échec de chargement de maquette au téléphone ; le gel reprend par la même commande) ; comparaison AC-F2..F6 non faite.

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes (2026-12-03, clôtures du 2026-12-04) : voir l'historique git. Relevé frais de chaque écran sur les trois appareils (téléphone 390 × 844, bureau 1440 et 1280 à la densité ×0,9), en série (`--attente 2500`), à la persona de la fiche — le téléphone à celle de `persona_par_appareil` quand la maquette le dessine à un autre niveau. Mesures dans `TCK-3065.json` ; rapports `takussan-web/.fidelite/CLO3/radar/TCK-3065/` (non versionnés). a-5 et a-6 (file vide, panne) par perturbateur ; a-3 ouvre le panneau de saisie ; a-8 au `viewer`.

| Écran | Appareil | Persona | Conformes | Écarts | Absents | % pixels | Zones (%) |
|---|---|---|---|---|---|---|---|
| annonces a-0 | téléphone | support | 26 | 20 | 16 | 10,67 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| annonces a-0 | bureau-1440 | support | 61 | 47 | 20 | 3,04 | rail 0,17 · colonne 0,15 |
| annonces a-0 | bureau-1280 | support | 61 | 47 | 20 | 3,25 | rail 0,17 · colonne 0,15 |
| annonces a-1 | téléphone | support | 26 | 20 | 16 | 10,67 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| annonces a-1 | bureau-1440 | super-admin | 65 | 47 | 20 | 3,05 | rail 0,09 · colonne 0,15 |
| annonces a-1 | bureau-1280 | super-admin | 65 | 47 | 20 | 3,27 | rail 0,09 · colonne 0,15 |
| annonces a-2 | téléphone | support | 26 | 14 | 30 | 11,74 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| annonces a-2 | bureau-1440 | support | 61 | 89 | 42 | 8,49 | rail 0,17 · colonne 0,15 |
| annonces a-2 | bureau-1280 | support | 61 | 89 | 42 | 9,1 | rail 0,17 · colonne 0,15 |
| annonces a-3 | téléphone | support | 26 | 20 | 31 | 17,83 | en-tête du téléphone 9,4 · barre d'onglets 22,09 |
| annonces a-3 | bureau-1440 | support | 61 | 55 | 30 | 70,33 | rail 99,7 · colonne 99,76 |
| annonces a-3 | bureau-1280 | support | 61 | 55 | 30 | 66,62 | rail 99,7 · colonne 99,76 |
| annonces a-4 | téléphone | support | 26 | 11 | 28 | 10,81 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| annonces a-4 | bureau-1440 | support | 61 | 38 | 17 | 2,93 | rail 0,17 · colonne 0,15 |
| annonces a-4 | bureau-1280 | support | 61 | 38 | 17 | 3,46 | rail 0,17 · colonne 0,15 |
| annonces a-5 | téléphone | support | 24 | 8 | 28 | 10,81 | en-tête du téléphone 0,01 · barre d'onglets 0,83 |
| annonces a-5 | bureau-1440 | support | 52 | 16 | 15 | 1,71 | rail 0,36 · colonne 0,13 |
| annonces a-5 | bureau-1280 | support | 52 | 16 | 15 | 1,88 | rail 0,36 · colonne 0,13 |
| annonces a-6 | téléphone | support | 25 | 7 | 31 | 26,6 | en-tête du téléphone 0,01 · barre d'onglets 0,83 |
| annonces a-6 | bureau-1440 | support | 52 | 11 | 21 | 19,33 | rail 0,36 · colonne 0,13 |
| annonces a-6 | bureau-1280 | support | 52 | 11 | 21 | 18,49 | rail 0,36 · colonne 0,13 |
| annonces a-7 | téléphone | support | 26 | 7 | 30 | 26,53 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| annonces a-7 | bureau-1440 | support | 53 | 16 | 14 | 1,18 | rail 0,17 · colonne 0,15 |
| annonces a-7 | bureau-1280 | support | 53 | 16 | 14 | 1,28 | rail 0,17 · colonne 0,15 |
| annonces a-8 | téléphone | viewer | 19 | 11 | 13 | 4,83 | en-tête du téléphone 5,11 · barre d'onglets 0,34 | — **lot fidélité 5** : 0,03 %, en-tête du téléphone 0,01 % (la carte de famille réservée titre la barre « Radar », `DeclarerEnTete forme="racine"`)
| annonces a-8 | bureau-1440 | viewer | 41 | 13 | 13 | 1,14 | rail 0,09 · colonne 0,01 |
| annonces a-8 | bureau-1280 | viewer | 41 | 13 | 13 | 1,25 | rail 0,09 · colonne 0,01 |
| annonces a-9 | téléphone | support | 26 | 20 | 16 | 10,67 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| annonces a-9 | bureau-1440 | support | 61 | 47 | 20 | 3,04 | rail 0,17 · colonne 0,15 |
| annonces a-9 | bureau-1280 | support | 61 | 47 | 20 | 3,25 | rail 0,17 · colonne 0,15 |

**a-6 (chargement) : non reproductible** — le squelette ne dure que le temps d'une lecture (< 300 ms) ; l'outil sait faire échouer une lecture (`--bloquer`, qui rend l'état d'erreur de a-7) ou réécrire sa réponse (`--fixtures`), jamais la retenir en vol ; relevé sans attente (`--sans-attente-donnees --attente 0`), les données sont déjà rendues. La ligne a-6 du tableau est donnée pour mémoire, non jugée ; l'état est éprouvé par le test du chargement (`radar/__tests__/page.test.tsx`).

Zones (la fiche étend `TCK-3036.json`) : rail 0,09 à 0,17 %, colonne 0,13 à 0,15 %, en-tête du téléphone 0,01 %, barre d'onglets 0 % — l'écran 1 (super-admin) se relève au téléphone en `console-support` (`persona_par_appareil`), sa maquette dessinant la barre du support. Hors compte, écrits : a-3, voile du `Sheet` de saisie (catégorie 2) ; a-5 et a-6, rail 0,36 % et barre d'onglets 0,83 % : le perturbateur vide aussi le tableau de bord, que la coque lit pour ses compteurs (« Annonces 4 », pastille de « Radar ») — même élément, autre donnée (catégorie 1) ; a-8, en-tête du téléphone 5,11 % : la maquette « Réservé » titre « Radar », la garde de page de la console titre la page (« Annonces ») — brique `GardeDePageDeConsole` (catégorie 2, signalée). **AC-F4 coché.**

**Écarts acceptés, par catégorie**

1. Donnée : lignes, comptes et annonceurs du jeu de dev (20 résultats sous « Toutes les étapes » au lieu de 12, autre ordre) ; « ↗ » absent des lignes sans URL (Facebook, WhatsApp) ; la ligne « Extraction échouée » porte son motif ; les compteurs de la coque sous perturbation (ci-dessus).
2. Brique partagée : largeurs de colonnes et en-têtes de `DataTable` ; `StatusBadge` 22/12 (pastille et en-têtes : catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte) ; `Button` sm ; voile, titre (« Saisie rapide » en Bricolage) et champs du `Sheet` de saisie (a-3) ; état d'erreur de la lecture (a-7 : `ErreurDeLecture` des briques, « Lecture momentanément indisponible » au lieu de « Le Radar n'a pas pu être chargé. ») ; titre « Réservé » de la garde (a-8). — **résolu, lot fidélité 5** pour le titre « Réservé » : la garde rend la carte de famille de la maquette sous la tête « Annonces / Radar » (a-8 : bureau 1,14 → 0,05 %, téléphone 4,83 → 0,37 %) ; reste le titre de la barre du téléphone (« Annonces » contre « Radar », 5,11 %), qui est la coque.
3. Encre opaque : encres translucides de la colonne et des libellés.
4. Choix assumé (Livraison, « Écarts de maquette ») : bouton « Saisir des annonces » ; « publié le … » absent (l'API ne le rend pas) ; puce « Passage n° 12 » ; tri des sources disparues ; panne et vide par les briques de la console.
5. Appariement de l'outil : les rôles de ligne des autres filtres (« ligne de source disparue », « ligne d'annonce (toutes les étapes) ») sont absents des écrans qui ne les montrent pas ; sous le voile (a-3), l'outil ne lit que le panneau ; « Radar » (titre de la maquette, libellé du rail) s'apparie au mauvais nœud.

**Défauts corrigés dans cette passe** : aucun dans le code ; la fiche déclare la persona du téléphone de l'écran 1 et le motif de a-6.

**AC-F2 et AC-F3 cochés** : le panneau de saisie (a-3) et l'état d'échec (a-7), non jugés à la clôture précédente, sont classés ci-dessus ; chaque écart et absent a sa catégorie. a-6 : non reproductible (ci-dessus).
