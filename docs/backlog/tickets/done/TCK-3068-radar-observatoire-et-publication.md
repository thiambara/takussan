---
id: TCK-3068
title: "Radar · Observatoire et publication au pixel : onglet et filtres dans l'adresse, « Voir le compte », Marché ouvert sur quatre chiffres-clés, sources disparues renvoyées aux Annonces ; liste de contrôle par annonce avant de publier"
status: done
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3064, TCK-3065]
blocks: []
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
tags: [front, console, super-admin, radar, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Que **chaque piste mène à un geste** — un compte à voir, une fiche à ouvrir, un bien à vérifier — et qu'avant un geste irréversible au nom d'une personne, le `super_admin` voie ce qui manque **avec son remède**, en tâches et non en erreurs ([audit 12](../../../qa/audit-ux-2026-11/12-console-radar.md), chantier **F**, décision **6a** ; ADR-0077 § 6, ADR-0079).

## Contrat de données

**Observatoire — lit** (inchangé, sauf `summary.median_days_online`, TCK-3064) : `GET observatory/advertisers` (dont `user_id`), `GET observatory?sections[]=…` (dont `summary`, `gone_sources` pour le compte du renvoi) ; le compte des sources disparues d'un bien public vient de `source_gone_online` (TCK-3064). **Adresse** : `?tab=advertisers|market&q=…&nature=…&since=…&type=…&contract=…&site=…&page=…`.

**Publication — lit et produit** (inchangé, `platform.radar.publish`) : `GET advertisers/{id}/publication-preview`, `POST …/publish` (idempotent), `GET …/published-message`, `POST …/publish-mandate` (drapeau `radar_mandate`, éteint), photos (`POST listings/{listing}/photos/fetch`, `POST/DELETE …/photos`).

**Gestes** : observatoire sous `platform.radar.operate` ; « Voir le compte › » vers `/super-admin/users/{user_id}`. Publication : la page est sous `platform.radar.publish` dans l'inventaire (TCK-3035) — la garde de TCK-3037 rend « Réservé » au `support` et au `viewer` **sans requête**.

## Direction UX / Artistique

- Maquettes de référence : `/fr/playground/maquettes?p=console-f12-observatoire&a=a`, écrans « Annonceurs (super-admin) », « Marché », « Marché vide », « Téléphone (lisible) », « Annonceurs (support : piste sans lien) » ; `?p=console-f12-publication&a=a`, écrans « Aperçu : une prête, une à compléter », « Confirmation », « Récapitulatif », « Réservé (support) » ; fichiers `…/pages/console/f12-observatoire.tsx`, `f12-publication.tsx`, `f12-donnees.ts`, `f12-pieces.tsx` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- **Observatoire** : onglets Annonceurs · Marché (seul l'onglet actif interroge l'API, gardé) ; classement : nom en lien vers la fiche de l'annonceur ; « À proposer : passage en agence » suivi de **« Voir le compte › »** au `super_admin`, de « Piste relevée pour l'équipe commerciale » (sans lien) au `support`. **Tranché à la rédaction** : on suit la maquette — le lien au `super_admin` seul — bien que le `support` porte `platform.users.view` (ADR-0047) ; l'élargir au `support` est une décision du porteur.
- **Marché** : quatre chiffres-clés en tête (où il manque le plus, médiane au m², durée médiane en ligne, sources disparues), puis les tableaux ; « Sources disparues de biens publiés » **quitte** le Marché : le chiffre-clé et un renvoi « 2 biens à vérifier › » mènent à `/super-admin/radar?stage=source_gone` (TCK-3065).
- **Publication** : aperçu du compte inchangé ; **une liste de contrôle par annonce**, en ambre (`warning`), jamais en rouge : ✓ champs complets · ✓ quartier rattaché · ⚠ photos 0/1 minimum, chaque point non tenu avec son remède (« Récupérer les photos de la source », « Déposer des photos », « Corriger sur la fiche › » vers `/super-admin/radar/{id}`) ; confirmation qui compte ce qui sera créé ; récapitulatif « Ce qui existe désormais » et « Reste à faire ». La même liste, résumée, est sur la fiche de l'annonceur (TCK-3062).
- **« Réservé (support) »** : l'encart réservé neutre de TCK-3037, avec le retour à la fiche de l'annonceur.
- Textes `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Chiffres, annonceurs, biens de la maquette | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Publication** (ADR-0077 § 6, ADR-0079) : rien n'est écrit avant la confirmation ; prise en charge exigée (« Prenez-le en charge pour déposer des photos et publier ») ; compte sans mot de passe, activation par code SMS ; « Elle ne se défait pas d'un clic » ; publication sous mandat derrière `radar_mandate` (éteint) avec sa propre confirmation ; idempotence gardée.
- **Le geste avant le lien**, trois niveaux : observatoire — `super_admin` voit « Voir le compte › », `support` la mention sans lien, `viewer` « Réservé » sans requête ; publication — `support` et `viewer` « Réservé » **sans** appel à `publication-preview` (ablation : monter la page avant la garde → le double reçoit l'appel → rouge).
- **Pas de régression** (inventaire « à garder » des §§ 5 et 8) : rang, nature, annonces (dont publiées), quartiers (« et 3 autres »), prix affichés par contrat, sites, piste commerciale ; recherche et filtre de nature ; filtres du Marché (vues depuis, type, contrat, site) ; cinq tableaux et leurs vides (« Les chiffres se remplissent avec la collecte automatique. ») ; « Titre construit » et son explication ; « Ressemble déjà à : le bien n° … » ; réserve de photos (0/20, ordre, retrait, progression) ; « déjà en ligne » et le second message.

## Delta à produire

- [x] `RadarObservatoire`, `ClassementAnnonceurs`, `MarcheRadar` : état dans l'adresse, lien de compte, chiffres-clés, renvoi des sources disparues.
- [x] `RadarPublication`, `CartePublication` : liste de contrôle et remèdes ; récapitulatif.
- [x] Références gelées de `console-f12-observatoire` et `console-f12-publication` a=a et fiche de fidélité.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — `?tab=market&type=apartment` ouvert dans un nouvel onglet rend l'onglet Marché filtré ; changer de filtre met l'adresse à jour.
- [x] AC2 — Un annonceur du classement avec `user_id = 42` et piste « compte » : au `super_admin`, un lien `/super-admin/users/42` « Voir le compte › » ; au `support`, aucun lien vers `/super-admin/users` dans la ligne (ablation : retirer le `<Geste>` → rouge).
- [x] AC3 — Marché : le tableau « Sources disparues de biens publiés » n'est plus rendu ; le renvoi a pour `href` `/super-admin/radar?stage=source_gone` et pour compte `source_gone_online`.
- [x] AC4 — Publication, une annonce sans photo et une complète : la première porte « ⚠ photos 0/1 » en `warning` (aucune classe `destructive`) avec « Récupérer les photos de la source » et « Déposer des photos » ; la seconde « ✓ » partout ; « Publier 1 annonce » ne coche que la prête.
- [x] AC5 — « Corriger sur la fiche › » mène à `/super-admin/radar/{id}` de l'annonce.
- [x] AC6 — `support` sur `/radar/advertisers/4/publish` : « Réservé » avec le retour à la fiche ; aucune requête `publication-preview`.
- [x] AC7 — Non-régression : `publication/__tests__/RadarPublication.test.tsx`, `RadarPublication.mandat.test.tsx`, `PhotosReserve.test.tsx`, `observatoire/__tests__/RadarObservatoire.test.tsx` gardés sans être affaiblis ; ce qu'ils ne couvrent pas parmi confirmation, récapitulatif, « déjà en ligne », mandat derrière le drapeau, prise en charge exigée, filtres du Marché, couvert par un test neuf nommé dans la PR.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3068.json` : les neuf écrans cités (cinq de l'observatoire, quatre de la publication), persona et route, état reproduit, rôles des composants de données, zones identiques (coque), alias ; références gelées par ce ticket.
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, le classement tient sans défilement horizontal (quartiers et prix tronqués) ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- Une carte de Dakar du marché (approche B, écartée).
- La publication en panneau depuis la fiche (approche B, écartée).
- « Signalée à l'équipe commerciale » comme geste (ambition de l'audit) : la mention seule.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **Observatoire** (`PageDeConsole`, garde interne retirée : la garde de page rend « Réservé » avant montage) : `?tab=` et filtres (`q`, `nature`, `page`, `since`, `type`, `contract`, `site`) par `useVueDansLUrl` ; nom → fiche ; « Voir le compte › » gardé par la sentinelle `super_admin` (le `support`, qui porte `platform.users.view`, a la mention) ; `user_id` demandé, le numéro ne l’est plus ; quartiers « premier et N autres » tronqués.
- **Marché** : quatre chiffres-clés (manque, médiane au m² du groupe le plus fourni — pas de médiane de médianes —, `median_days_online`, `source_gone_online` du tableau de bord), renvoi `/super-admin/radar?stage=source_gone` ; `gone_sources` ni demandée ni rendue ; vide « Les chiffres se remplissent… » ; les comptes d’avant en une ligne.
- **Publication** : liste de contrôle par annonce (champs, quartier, photos, tout autre code), ambre, remèdes (gestes de la réserve déplacés dans le point — `ActionsDeLaReserve` —, « Corriger sur la fiche › ») ; « 1 prête sur 2 », barre du bas collante ; récapitulatif « Voir le compte › » et « Reste à faire ». « Réservé » : `PageReservee` reçoit un `retour` ; la garde de la coque le calcule (`ficheDeRetour`) — seule la page « Publier pour lui » en change, au seul `support` (test d’inventaire).
- Tests neufs : `RadarObservatoire.tck-3068.test.tsx` (10), `RadarPublication.tck-3068.test.tsx` (7). Ablations rouges : lien hors geste (AC2), garde de coque ouverte (AC6, la requête part), point en rouge (AC4), retour sans geste (viewer).
- Hérités modifiés au minimum : contrat (`fields`, `gone_sources`), testid `radar-publication-controles-<id>`, deux tests de refus interne remplacés par ceux de la garde.
- Écarts : tableau `ecarts_acceptes` de `fidelite/TCK-3068.json` (filtre « Depuis » du classement sans API, `FilterBar`, tableaux empilés, date d’accord absente de l’aperçu).

### Fidélité (passe du 2026-12-03)

| écran · appareil | conformes | écarts | absents | % pixels |
|---|---|---|---|---|
| observatoire a-0 · telephone | 6 | 14 | 44 | 14.68 % |
| observatoire a-0 · bureau-1440 | 30 | 31 | 77 | 7.29 % |
| observatoire a-0 · bureau-1280 | 30 | 31 | 77 | 7.87 % |
| observatoire a-1 · telephone | 6 | 8 | 35 | 10.15 % |
| observatoire a-1 · bureau-1440 | 32 | 16 | 45 | 9.05 % |
| observatoire a-1 · bureau-1280 | 32 | 16 | 45 | 9.1 % |
| observatoire a-2 · telephone | 6 | 8 | 35 | 10.15 % |
| observatoire a-2 · bureau-1440 | 32 | 20 | 32 | 3.88 % |
| observatoire a-2 · bureau-1280 | 32 | 20 | 32 | 4.16 % |
| observatoire a-3 · telephone | 11 | 12 | 33 | 14.14 % |
| observatoire a-3 · bureau-1440 | 28 | 31 | 77 | 7.28 % |
| observatoire a-3 · bureau-1280 | 28 | 31 | 77 | 7.86 % |
| observatoire a-4 · telephone | 11 | 12 | 33 | 14.14 % |
| observatoire a-4 · bureau-1440 | 28 | 31 | 77 | 7.28 % |
| observatoire a-4 · bureau-1280 | 28 | 31 | 77 | 7.86 % |
| publication a-0 · telephone | 0 | 6 | 35 | 13.14 % |
| publication a-0 · bureau-1440 | 34 | 62 | 42 | 14.34 % |
| publication a-0 · bureau-1280 | 34 | 62 | 42 | 14.32 % |
| publication a-1 · telephone | 0 | 6 | 35 | 13.14 % |
| publication a-1 · bureau-1440 | 34 | 64 | 37 | 88.75 % |
| publication a-1 · bureau-1280 | 34 | 64 | 37 | 87.6 % |
| publication a-3 · telephone | 0 | 7 | 20 | 5.68 % |
| publication a-3 · bureau-1440 | 26 | 9 | 10 | 1.21 % |
| publication a-3 · bureau-1280 | 26 | 9 | 10 | 1.33 % |

Zones > 0,5 % : aucune.

- Corrections : `CompteACreer` sur deux colonnes au bureau (compte, nom, téléphone | espace), titre 14 px, numéro formaté (`formaterTelephone`, test mis à jour) ; balayage `text-xs` → 12 px ; classement : en-têtes 12 px, quartiers et prix 13 px, sites et « dont N publiée » 11 px au bureau.
- Non relevé : publication écran 1 (confirmation) — aucune annonce prête en dev, « Publier » désactivé ; écran 2 non relevé par conception. Données de publication posées par la session (annonceur 14, annonce 20), défaites par elle.

Écarts acceptés :

- Écarts de brique (signalés, passe des briques à part — non corrigés ici) : `StatusBadge` (bord 1 px, rayon, 21,6 px de haut au lieu de 20, 10,8 px/500 au lieu de 11 px/600) ; `Button` sm (28,8 px de haut au lieu de 32, rayon 9) ; `DataTable` (cellules : padding qui rétrécit les textes, boîtes d'en-tête 40 px) ; `PuceDeFiltre` à la densité ×0,9 ; `PageDeConsole` (`space-y-6`, titre et sous-titre en 417 px au lieu de 848, en-tête du téléphone).
- Écarts de coque : trait des icônes lucide (`globals.css` : 1,75 au téléphone, 1,5 dès md, au lieu de 2) ; libellé « Radar » de la colonne ; barre d'onglets du téléphone du super-admin.
- Voile des dialogues et bord transparent de `Button` : primitives partagées avec `/app` (ADR-0142 § 3) — d'où les écrans de dialogue à 65-89 % de pixels (le voile couvre la page).
- Encre douce (TCK-658) : textes en `rgb(… / 0.8, 0.75, 0.6)` au lieu d'une encre pleine.
- Données : la base de dev n'est pas celle de la maquette (noms, dates, comptes, longueurs de texte) — écarts de largeur et de contenu.
- Résidu de densité : des textes de 13 px restent à 12,6 (`text-sm` ×0,9) et quelques-uns lisent 12 là où la maquette écrit 11 ou 13 ; non repris un par un.
- Publication au téléphone : 0 conforme (maquette dédiée, structurel, NON accepté).

- AC-F1 déjà coché. AC-F4 coché : aucune zone > 0,5 %. AC-F5 coché. AC-F6 coché : classement 940/940 à 1280 ; document 0 à 1024 et 768. AC-F2/F3 non cochés (briques, téléphone de la publication).
- Rapports : `takussan-web/.fidelite/TCK-3068/` (non versionné).

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 30 conformes · 31 écarts · 7,57 % (avant : 30 · 31 · 7,29 %) ; a-0 téléphone 6 conformes · 14 écarts · 14,97 % (avant : 6 · 14 · 14,68 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

**Publication au téléphone (passe structurelle du 2026-12-03)** — maquette `PublicationTelephone`. **Écart structurel NON fermé.** Fait : recomposition des conteneurs seulement (cadres, retraits, titres de bande, barre basse) ; tous les ajouts sont des classes `max-md:` — bureau inchangé par construction (`git diff -U0`). Cartes serrées à 12 px, « Ce qui sera créé » en 14 px, barre « Publier » en bas de l'écran (bouton pleine largeur de 44 px au-dessus des onglets ; le résumé reste aux lecteurs d'écran).

| écran · appareil | conformes | écarts | absents du produit | absents de la maquette | % pixels |
|---|---|---|---|---|---|
| publication a-0 · telephone | 0 | 8 | 2 | 32 | 18.8 % |
| publication a-3 · telephone | 0 | 7 | 2 | 18 | 5.68 % |

- a-0 n'est pas comparable au 13,14 % d'avant : l'état semé ici n'a PAS de prise en charge (« Prendre en charge » à l'écran) — quatre photos AJOUTÉES à la réserve de l'annonce 20, rien d'existant modifié ; annulation écrite et éprouvée d'abord, jouée après le relevé (0 photo, scratchpad `structb/seed/`). L'annonce 20 reste « à compléter » (quartier manquant).
- Gestes au téléphone : test « Téléphone — chaque geste du bureau reste atteignable » de `RadarPublication.tck-3068.test.tsx` (ablation `max-md:hidden` sur la barre → rouge, restauré au md5) ; au navigateur à 390 px, 0 geste sans boîte (15 gestes).
- Non fait, de la page : le corps de `CartePublication` (liste de contrôle, réserve de photos) et la liste de `CompteACreer` restent ceux du bureau empilés ; la maquette les résume en deux lignes (« Ce qui sera créé », « Photos : 0 · à compléter »).
- Non fait, de la coque (signalé) : en-tête de détail absent — même écart que TCK-3062.
- Rapports : `takussan-web/.fidelite/STRUCT-B/TCK-3068/` (non versionné).

**En-tête de détail de la coque (ADR-0142, amendement)** : « ← » et « Publier pour … » montent dans la barre de la publication, onglets effacés. Reste : le corps de `CartePublication` et la liste de `CompteACreer` au téléphone.

**Contenu intérieur du téléphone (passe STRUCT-C du 2026-12-03)** — maquette `PublicationTelephone`. `CompteACreer` : sous `md`, libellés aux lecteurs d'écran, valeurs en une ligne 14 px séparées par « · » (pseudo-élément) ; la note sur le numéro non vérifié reste visible (information de sûreté). `CartePublication` : sans trait sous l'en-tête, état (« Prête » / « N points à faire ») sous le titre en 14 px, points TENUS de la liste de contrôle masqués au téléphone (sans geste par construction : seuls les points à faire portent un remède) ; corps aligné sous le titre.

| écran · appareil | conformes | écarts | absents (total) | % pixels |
|---|---|---|---|---|
| publication a-0 · telephone (« Publier 1 annonce » actif) | 4 | 5 | 20 | 29.38 % |
| publication a-3 · telephone | 0 | 7 | 20 | 5.68 % |

- État semé (script d'annulation écrit et éprouvé d'abord, `scratchpad/structc/seed-pub/`) : copie AJOUTÉE de l'annonce 20 rattachée à Fann, liée au message 11 de l'accord valide 5, quatre photos en réserve ; prise de l'annonceur 14 pour `super@takussan.sn` (colonnes d'avant sauvegardées). Défait après relevé, vérifié : annonce et lien absents, colonnes de prise et `updated_at` rendus.
- Avant la passe, même état : 4 conformes · 5 écarts · 18,94 % ; le % monte parce que la carte de prise en charge (« Vous traitez… / Rendre », geste, absente de la maquette) décale tout de ~100 px, et que la carte bloquée garde ses remèdes (« Déposer des photos », « Corriger sur la fiche › » : gestes).
- Restent : la carte n'est pas résumée en deux lignes (remèdes et réserve de photos à boutons de retrait = gestes) ; titre « Ce qui sera créé au nom de … » au lieu de « Ce qui sera créé ».
- Gestes : `RadarPublication.tck-3068.test.tsx` « Téléphone — chaque geste du bureau reste atteignable » vert. AC-F2/F3 restent non cochés.
- Rapports : `takussan-web/.fidelite/STRUCT-C/TCK-3068/` (non versionné).

### Fidélité (clôture du 2026-12-04)

Relevé frais au téléphone (390 × 844) et à 1440 (densité ×0,9), données de dev, sans semis (aucun bloc présent d’un seul côté n’était un état reproductible par ajout seul) ; mesures dans `TCK-3068.json`.

| Écran | Appareil | Conformes | Écarts | Absents | % pixels |
|---|---|---|---|---|---|
| observatoire a-0 | bureau-1440 | 60 | 34 | 78 | 7,55 |
| observatoire a-0 | telephone | 16 | 21 | 44 | 15,03 |
| observatoire a-1 | bureau-1440 | 62 | 19 | 46 | 8,89 |
| observatoire a-1 | telephone | 16 | 15 | 35 | 10,11 |
| observatoire a-2 | bureau-1440 | 62 | 23 | 33 | 3,87 |
| observatoire a-2 | telephone | 16 | 15 | 35 | 10,11 |
| observatoire a-3 | bureau-1440 | 56 | 34 | 78 | 7,56 |
| observatoire a-3 | telephone | 26 | 14 | 34 | 14,48 |
| observatoire a-4 | bureau-1440 | 56 | 34 | 78 | 7,56 |
| observatoire a-4 | telephone | 26 | 14 | 34 | 14,48 |
| publication a-0 | bureau-1440 | 64 | 64 | 45 | 15,07 |
| publication a-0 | telephone | 7 | 7 | 20 | 28,56 |
| publication a-3 | bureau-1440 | 54 | 12 | 11 | 1,21 |
| publication a-3 | telephone | 0 | 11 | 22 | 5,68 |

Zones — la fiche n’héritait pas des zones de la coque (`zones` en texte libre, non mesurées) ; elle étend désormais `TCK-3036.json`. Relevé frais : rail 0,09-0,17 %, colonne 0,15 % ; **barre d’onglets du téléphone du super-admin 7,17 %** (observatoire a-0 à a-2 ; coque) ; en-tête de la publication au support 9,33 % (« Réservé » générique, catégorie 2). **AC-F4 décoché** (la coche du 2026-12-03 reposait sur des zones non mesurées).

**Accepted gaps, by category**

1. **Data.**
   - Ranking, counts and prices from the dev dataset ("Location 450 000 F CFA", in place of the mock-up's ranges).
   - The lead pill "À démarcher / Contacté", where the mock-up has "À proposer : passage en agence".
2. **Shared component.**
   - `DataTable` headers in capitals.
   - `StatusBadge` 22/12.
   - The super-admin phone tab bar (shell, flagged).
   - The publish page's "Réservé" state for the support role, which is the generic one from `PageDeConsole` (TCK-3037). The mock-up draws a dedicated card under a detail header ("Publier pour Ibrahima Fall").
3. **Opaque ink.**
4. **Accepted choice.** The "accepted gaps" table in `TCK-3068.json`:
   - the ranking's "Depuis" filter, which has no API;
   - the stacked tables;
   - no consent date in the preview.

**Defects fixed**
- The ranking filters are now one compact line, like the listings list:
  - search (w-56);
  - "Nature Toutes ▾";
  - on the right, "Classés par nombre d'annonces vues ailleurs", the count, and "Réinitialiser" (only when a filter is active).
- This replaces the two-column `FilterBar` and the "Toutes les natures" select.
- New keys: `ranking.sortedBy`, `ranking.filters.nature`, `ranking.filters.anyShort`. The `anyNature` key is removed.

**Not explained, so AC-F2/F3 stay unticked**
- On the phone, the publication (a-0, 28 %) stacks the desktop panels.

#### Coque et briques (clôture du 2026-12-04, ADR-0142 amendement)

« Publier pour un annonceur » au support : la garde rend désormais une carte sous la tête de la page (`CarteReservee`, maquette a-3), et non plus la page « Réservé » générique ; au téléphone, barre de détail et pas d'onglets. Re-relevés a-3 : téléphone 5,68 → 0,45 % (en-tête 4,44 % : le titre est « Publier pour un annonceur » et non le nom de l'annonceur, que la garde ne lit pas sans requête — donnée) ; 1440 1,21 → 0,23 % (rail 0,17, colonne 0,15). **La barre d'onglets du super-admin à 7,17 % (observatoire) est le même cas que TCK-3061** : `ObservatoireTelephone` est dessiné en `niveau="support"` pour tous les écrans ; à relever en `console-support`.
Rapports : `takussan-web/.fidelite/TCK-3068/coque2/`.

#### Barre d'onglets au niveau support (clôture du 2026-12-04, suite)

Fiche `TCK-3068.json` : les écrans 0, 1 et 2 de l'observatoire (super-admin) déclarent `persona_par_appareil.telephone = console-support` avec leur motif (`ObservatoireTelephone` est dessiné en `niveau="support"`). La publication n'est pas concernée : ses maquettes téléphone n'ont pas de barre d'onglets (barre « Publier » en bas), et `/advertisers/14/publish` au support est la carte « Réservé ». Rapports : `takussan-web/.fidelite/DETAIL2/b-console-f12-observatoire-*` (non versionné).

| écran · téléphone (console-support) | conformes | écarts | absents (produit · maquette) | % pixels | en-tête | barre d'onglets |
|---|---|---|---|---|---|---|
| observatoire a-0 | 26 | 14 | 1 · 33 | 13,8 | 0,01 | **0** (7,17 avant) |
| observatoire a-1 | 27 | 8 | 2 · 22 | 9,8 | 0,01 | **0** (7,17) |
| observatoire a-2 | 27 | 8 | 2 · 22 | 9,8 | 0,01 | **0** (7,17) |
| observatoire a-3 | 26 | 14 | 1 · 33 | 13,81 | 0,01 | 0 |
| observatoire a-4 | 26 | 14 | 1 · 33 | 13,81 | 0,01 | 0 |

AC-F4 reste **non coché** : la barre d'onglets est réglée partout, mais l'en-tête de la publication au support (a-3) est à 4,44 % — titre « Publier pour un annonceur » contre le nom de l'annonceur (donnée que la garde ne lit pas) ; il faut le déclarer comme sous-rectangle de donnée (`sauf`) dans la fiche, ou accepter l'écart par écrit.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre final — bureau 1440 (f12-observatoire a-0) rail 0,09 %, colonne 0,15 % ; téléphone (f12-observatoire a-0) en-tête du téléphone 0,01 %, barre d'onglets 7,18 %. Barre d'onglets du téléphone à 7,18 % : la maquette f12 place « Recherche » en troisième case, la coque la place en deuxième (onglets du niveau support, décision 9 de l'ADR-0142 et TCK-3061). Catégorie 4, préexistant. Rapports : `takussan-web/.fidelite/COQUE3/t/fin-TCK-3068-*`.
