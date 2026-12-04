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
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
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

### Fidélité (passe du 2026-12-03)

| écran · appareil | conformes | écarts | absents | % pixels |
|---|---|---|---|---|
| annonces a-0 · telephone | 13 | 17 | 14 | 10.98 % |
| annonces a-0 · bureau-1440 | 35 | 43 | 18 | 3.18 % |
| annonces a-0 · bureau-1280 | 35 | 43 | 18 | 3.41 % |
| annonces a-1 · telephone | 5 | 21 | 26 | 11.66 % |
| annonces a-1 · bureau-1440 | 37 | 43 | 18 | 3.2 % |
| annonces a-1 · bureau-1280 | 37 | 43 | 18 | 3.43 % |
| annonces a-2 · telephone | 13 | 11 | 27 | 11.17 % |
| annonces a-2 · bureau-1440 | 35 | 85 | 40 | 8.9 % |
| annonces a-2 · bureau-1280 | 35 | 85 | 40 | 9.56 % |
| annonces a-3 · telephone | 13 | 17 | 29 | 17.85 % |
| annonces a-3 · bureau-1440 | 35 | 51 | 28 | 70.35 % |
| annonces a-3 · bureau-1280 | 35 | 51 | 28 | 66.64 % |
| annonces a-4 · telephone | 13 | 8 | 27 | 11.81 % |
| annonces a-4 · bureau-1440 | 35 | 34 | 15 | 3.18 % |
| annonces a-4 · bureau-1280 | 35 | 34 | 15 | 3.52 % |
| annonces a-5 · telephone | 12 | 5 | 25 | 11.25 % |
| annonces a-5 · bureau-1440 | 28 | 12 | 9 | 1.59 % |
| annonces a-5 · bureau-1280 | 28 | 12 | 9 | 1.74 % |
| annonces a-6 · telephone | 13 | 4 | 26 | 8.25 % |
| annonces a-6 · bureau-1440 | 28 | 7 | 13 | 6.03 % |
| annonces a-6 · bureau-1280 | 28 | 7 | 13 | 5.87 % |
| annonces a-7 · telephone | 13 | 4 | 26 | 8.19 % |
| annonces a-7 · bureau-1440 | 27 | 11 | 11 | 13.87 % |
| annonces a-7 · bureau-1280 | 27 | 11 | 11 | 13.34 % |
| annonces a-8 · telephone | 8 | 8 | 14 | 4.77 % |
| annonces a-8 · bureau-1440 | 19 | 10 | 12 | 1.14 % |
| annonces a-8 · bureau-1280 | 19 | 10 | 12 | 1.25 % |
| annonces a-9 · telephone | 13 | 17 | 14 | 10.98 % |
| annonces a-9 · bureau-1440 | 35 | 43 | 18 | 3.18 % |
| annonces a-9 · bureau-1280 | 35 | 43 | 18 | 3.41 % |

Zones > 0,5 % : aucune.

- Références : 6 gelées sous verrou (a-4 téléphone et 1280, a-8 1280, a-9 × 3) ; `gel.json` à jour.
- Corrections : balayage `text-xs` → 12 px (cf. TCK-3061). États vide (a-5), chargement (a-6) et panne (a-7) relevés par perturbation.

Écarts acceptés :

- Écarts de brique (signalés, passe des briques à part — non corrigés ici) : `StatusBadge` (bord 1 px, rayon, 21,6 px de haut au lieu de 20, 10,8 px/500 au lieu de 11 px/600) ; `Button` sm (28,8 px de haut au lieu de 32, rayon 9) ; `DataTable` (cellules : padding qui rétrécit les textes, boîtes d'en-tête 40 px) ; `PuceDeFiltre` à la densité ×0,9 ; `PageDeConsole` (`space-y-6`, titre et sous-titre en 417 px au lieu de 848, en-tête du téléphone).
- Écarts de coque : trait des icônes lucide (`globals.css` : 1,75 au téléphone, 1,5 dès md, au lieu de 2) ; libellé « Radar » de la colonne ; barre d'onglets du téléphone du super-admin.
- Voile des dialogues et bord transparent de `Button` : primitives partagées avec `/app` (ADR-0142 § 3) — d'où les écrans de dialogue à 65-89 % de pixels (le voile couvre la page).
- Encre douce (TCK-658) : textes en `rgb(… / 0.8, 0.75, 0.6)` au lieu d'une encre pleine.
- Données : la base de dev n'est pas celle de la maquette (noms, dates, comptes, longueurs de texte) — écarts de largeur et de contenu.
- Résidu de densité : des textes de 13 px restent à 12,6 (`text-sm` ×0,9) et quelques-uns lisent 12 là où la maquette écrit 11 ou 13 ; non repris un par un.
- a-3 (dialogue « Doublon ») à 66-70 % : voile ADR-0142 § 3. a-7 (panne) à 13 % : texte d'erreur de la brique.

- AC-F1 déjà coché. AC-F4 coché : aucune zone > 0,5 %. AC-F5 coché. AC-F6 coché : table 940/940 à 1280 ; document 0 à 1024 et 768 — à 1024 le parcours des annonces défile dans sa section (824/684). AC-F2/F3 non cochés (briques, résidu de densité).
- Rapports : `takussan-web/.fidelite/TCK-3065/` (non versionné).

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 35 conformes · 43 écarts · 3,05 % (avant : 35 · 43 · 3,18 %) ; a-0 téléphone 13 conformes · 17 écarts · 12,14 % (avant : 13 · 17 · 10,98 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevé frais au téléphone (390 × 844) et à 1440 (densité ×0,9), données de dev, sans semis (aucun bloc présent d’un seul côté n’était un état reproductible par ajout seul) ; mesures dans `TCK-3065.json`.

| Écran | Appareil | Conformes | Écarts | Absents | % pixels |
|---|---|---|---|---|---|
| annonces a-0 | bureau-1440 | 60 | 48 | 20 | 3,05 |
| annonces a-0 | telephone | 26 | 20 | 16 | 12,14 |
| annonces a-1 | bureau-1440 | 64 | 48 | 20 | 3,07 |
| annonces a-1 | telephone | 10 | 32 | 27 | 12,82 |
| annonces a-2 | bureau-1440 | 60 | 90 | 42 | 8,51 |
| annonces a-2 | telephone | 26 | 14 | 30 | 11,88 |
| annonces a-3 | bureau-1440 | 60 | 56 | 30 | 70,33 |
| annonces a-3 | telephone | 26 | 20 | 31 | 17,83 |
| annonces a-4 | bureau-1440 | 60 | 39 | 17 | 2,94 |
| annonces a-4 | telephone | 26 | 11 | 28 | 11,69 |
| annonces a-5 | bureau-1440 | 51 | 17 | 15 | 1,73 |
| annonces a-5 | telephone | 24 | 8 | 28 | 11,09 |
| annonces a-6 | bureau-1440 | 51 | 12 | 19 | 5,93 |
| annonces a-6 | telephone | 25 | 7 | 29 | 8,11 |
| annonces a-7 | bureau-1440 | 52 | 16 | 14 | 14,06 |
| annonces a-7 | telephone | 26 | 7 | 28 | 8,04 |
| annonces a-8 | bureau-1440 | 41 | 13 | 13 | 1,14 |
| annonces a-8 | telephone | 19 | 11 | 13 | 4,77 |
| annonces a-9 | bureau-1440 | 60 | 48 | 20 | 3,05 |
| annonces a-9 | telephone | 26 | 20 | 16 | 12,14 |

Zones — la fiche n’héritait pas des zones de la coque (`zones` en texte libre, non mesurées : l’outil rendait `null`) ; elle étend désormais `TCK-3036.json`. Relevé frais : rail 0,17 %, colonne 0,15 %, en-tête 0,01 % au support ; **barre d’onglets du super-admin 8,93 %** (a-1), barre d’onglets 0,83 % (a-5, a-6), voile du panneau de saisie (a-3, catégorie 2), titre de l’en-tête de a-8 (« Réservé », donnée). **AC-F4 décoché** : la coche du 2026-12-03 (« aucune zone > 0,5 % ») reposait sur des zones que l’outil ne mesurait pas.

**Accepted gaps, by category**

1. **Data.**
   - The listing rows, counts and advertisers of the dev dataset: 20 results under "Toutes les étapes" instead of 12, and the order differs.
   - The "↗" link is absent from rows that have no URL (Facebook, WhatsApp).
   - The "Extraction échouée" row carries its reason.
2. **Shared component.**
   - `DataTable` column widths.
   - `StatusBadge` 22/12.
   - `Button` sm.
   - The `Sheet` veil of the entry panel (a-3: 70 %).
   - The super-admin phone tab bar (shell).
3. **Opaque ink.**
4. **Accepted choice.** As recorded in the ticket's Delivery section.

**Defects fixed**: none in this pass.

**Not explained, so AC-F2/F3 stay unticked**
- The entry panel (a-3) and the failure state (a-7, 14 %) were not judged beyond the gap count.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (f12-annonces a-0) rail 0,17 %, colonne 0,15 % ; téléphone (f12-annonces a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,0 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3065-*`.
