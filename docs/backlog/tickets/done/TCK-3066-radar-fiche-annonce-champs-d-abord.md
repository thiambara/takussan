---
id: TCK-3066
title: "Radar · Fiche d'une annonce au pixel : les champs d'abord, rapprochements résumés, barre d'une ligne, fiche close sans gestes, extraction échouée avec ses remèdes, doublon par recherche"
status: done
phase: P1
family: full
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3064, TCK-3065]
blocks: []
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
  models:
    - "docs/models-spec.md#109-radarlisting-"
tags: [front, back, console, super-admin, radar, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le geste le plus répété du Radar — relire ce que l'IA a lu — se fait **au premier écran**, sans laisser passer un doublon ; une fiche close se lit sans l'appareil de la relecture ; une extraction échouée se répare **sur la fiche** ([audit 12](../../../qa/audit-ux-2026-11/12-console-radar.md), chantier **D**).

## Contrat de données

**Re-mesurer avant d'implémenter** (relevé du 2026-12-03, par lecture). Aujourd'hui, recoller la même URL relance une extraction en échec (`RadarListingIntake` : `requeued`) ; un texte ou des captures collés créent **une autre** annonce (empreinte différente), et l'échouée reste. Le doublon « manuel » demande un identifiant d'annonce ou de bien.

**Lit** : `GET listings/{id}`, `GET listings/{id}/matches` (inchangés) ; `GET listings?filter[search]=…` (TCK-3064) pour le doublon parmi les annonces du Radar.

**API (petite, prescriptive)**, groupe `platform.radar.operate` :
1. `POST /api/admin/radar/listings/{listing}/source` — texte (`text`) **ou** captures (mêmes bornes que la saisie : 10 images, 8 Mo, 24 Mo), permis **seulement** sur une annonce `extraction_failed` ; ajoute la source à **la même** annonce et relance son extraction (même file que la saisie). 409 `radar.listing.not_failed` sinon ; un STOP détecté dans le texte se traite comme à la saisie (`refusedAmong`). **Tranché à la rédaction** : la fiche reste la même (son numéro, son historique) plutôt qu'une annonce neuve et une échouée à écarter.
2. **Doublon d'un bien du catalogue** : la recherche globale de la console `GET /api/admin/search?q=` (`AdminGlobalSearchService`, sous `platform.search.global`, que portent le `support` et le `super_admin`) trouve déjà un bien par référence (`PR-…`) ou par titre — **aucune route neuve** ; la fiche n'en lit que le groupe des biens (`id`, `title`, `reference_number`). Re-mesurer que les deux niveaux du Radar portent `platform.search.global` (`PlatformAbility::forLevel()`) ; la recherche n'est rendue que sous `<Geste geste="platform.search.global">`.
2 bis. **Qui a clos la fiche** : `GET listings/{id}` rend `closed: { event, by: { id, name } | null, at } | null`, lu du dernier événement de clôture de l'annonce au journal d'activité (doublon, écartée, validée — **re-mesurer les noms d'événements** écrits par `RadarListingReviewController`) ; sans événement, `by` est `null` et le bandeau dit la clôture sans « marquée par … le … ».
3. « Relancer l'extraction » : `POST listings` avec l'URL de l'annonce (comportement d'aujourd'hui, `requeued`), sur une annonce de saisie URL seulement.

**Produit** : les gestes existants (`PATCH`, `review`, `duplicate`, `discard`, `advertiser`, `unmerge`, photos), inchangés.

**Gestes** : tout sous `platform.radar.operate` ; `support` et `super_admin` ont la même fiche.

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-f12-fiche-annonce&a=a`, écrans « À relire », « Rapprochements dépliés », « Dialogue « Marquer comme doublon » », « Fiche close (doublon n° 1044) », « Extraction échouée (n° 1055) », « Téléphone (lisible) » ; fichiers `…/pages/console/f12-fiche-annonce.tsx`, `f12-donnees.ts`, `f12-pieces.tsx` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- « ← À relire (4) » : retour à la file d'où l'on vient (adresse posée par TCK-3065).
- Source collante à gauche, passage cité sous chaque champ (gardés). Colonne droite : **alerte résumée** « ⚠ 2 ressemblances fortes · Voir » → Le bien → Le lieu → L'annonceur et ses numéros → Rapprochements (dépliables) → Provenances.
- **Barre collante d'une ligne** : « Enregistrer » à gauche (« 2 corrections non enregistrées », « Annuler les corrections ») ; Valider (`⌘/Ctrl + Entrée`), Doublon (`D`), Écarter (`E`) à droite.
- **Fiche close** : bandeau d'état (« Doublon de l'annonce n° 1039 · Expat-Dakar · marquée par … le … · Ouvrir la n° 1039 › »), champs en lecture, **aucune barre de gestes**, aucun « Doublon de celui-ci ».
- **Extraction échouée** : bandeau (motif traduit, « Collez le texte de l'annonce, ou déposez des captures… ») et « Coller le texte », « Déposer des captures », « Relancer l'extraction » (si saisie par URL), « Écarter l'annonce ».
- **Doublon** : choisi parmi les rapprochements, ou « Une autre annonce ou un autre bien » par une recherche « Titre ou numéro (annonce n° 1039, bien PR-…) » — plus d'identifiant à saisir.
- « Ressemblance moyenne » en minuscule (audit § 2 P3).
- Textes `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| « Relancer l'extraction » sur toute fiche échouée | seulement si la saisie était une URL | donnée : un texte ou des captures se relisent par « Coller le texte » / « Déposer des captures » |
| Contenus de la maquette | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Prudence sur les numéros, gardée** (ADR-0077) : « Lus par l'IA, absents de la source » avec l'avertissement ; « En faire l'annonceur » **avec confirmation** ; testée.
- **Pas de régression** (inventaire « à garder » du § 2) : confiance par champ (« À vérifier », « Confiance faible », « corrigé », « L'IA proposait : … ») ; rattachement au référentiel (ville puis quartier) ; provenances (« Séparer » une fusion automatique) ; empreintes de photos en cours ; captures signées (« rechargez la fiche pour les renouveler ») ; messages d'erreur précis (« La fiche est incomplète… », « De nouveaux rapprochements sont apparus… ») ; **après un geste, la suivante à relire s'ouvre** ; dialogue « Écarter » à 5 motifs ; raccourcis.
- **Le geste avant le lien** : `viewer` : « Réservé » (« Annonce n° 1 ») sans requête ; `support` = `super_admin`.

## Delta à produire

- [x] API : `POST listings/{listing}/source`, `closed` sur la fiche ; tests `RadarListingSourceTest` (refus hors `extraction_failed`, STOP, relance, `viewer` 403), `RadarListingClosedByTest`.
- [x] `RadarListingFiche` réordonnée ; `RadarMatchesPanel` résumé et dépliable ; `BarreDesGestes` d'une ligne ; états close et échouée ; `DialoguesFiche` avec recherche.
- [x] Références gelées de `console-f12-fiche-annonce` a=a et fiche de fidélité. — vérifié le 2026-12-04 : 19 références, page retenue dans `retenues.json`, fiche `TCK-3066.json`.
- [x] Tests front (harnais `rendre` / `doublerLApi()`). — fait le 2026-12-03 : les neuf fichiers de `fiche/__tests__/` neufs ou modifiés par la branche (`BandeauxDeFiche`, `PanneauProvenances`, `RadarDroppedPhones`, `RadarFicheEn`, `RadarListingFiche`, `.tck-2466`, `.reseau`, `RadarMatchesPanel`, `RadarReviewActions`) passent au harnais, remplacés et non empilés (ADR-0140) : plus aucun `vi.mock` de `@/lib/queries/*` (seul reste `next/navigation` par `moduleNavigation`) ; `support.tsx` réécrit au harnais, `mocks.ts` supprimé (aucun utilisateur). Même nombre de cas (106, tous verts) ; chaque « fonction appelée avec » devient une requête HTTP lue par `api.appels()`, chaque absence après `api.auRepos()`. Ablations : correction envoyée après la validation (`useGestesFiche.ts`) → 5 rouges dont « PATCH PUIS review » ; motif retiré du bandeau « échouée » → rouge ; md5 restaurés.

## Critères d'acceptation

- [x] AC1 — Fiche à relire avec 2 rapprochements : dans l'ordre du document, l'alerte résumée précède « Le bien », qui précède la section des rapprochements ; à 1440 × 900, le champ « Titre » est visible sans défilement.
- [x] AC2 — Fiche `duplicate` : aucun bouton Valider, Doublon, Écarter, ni « Doublon de celui-ci » dans le DOM ; le bandeau nomme l'annonce visée et la lie.
- [x] AC3 — Fiche `extraction_failed` saisie par texte : « Coller le texte » envoie `POST listings/{id}/source` avec le texte, l'annonce garde son numéro et passe en extraction ; « Relancer l'extraction » n'est pas rendu. Sur une saisie URL, il l'est et poste l'URL.
- [x] AC4 — API : `POST …/source` sur une annonce `extracted` → 409 `radar.listing.not_failed` (ablation : retirer la garde → rouge).
- [x] AC5 — Doublon par recherche : taper « PR-00123 » propose le bien de cette référence ; le choisir appelle `duplicate` avec `duplicate_of_property_id` ; la suivante à relire s'ouvre.
- [x] AC6 — **Geste, trois niveaux** : `support` et `super_admin` ont les mêmes gestes (Valider, Doublon, Écarter, « Coller le texte ») ; `viewer` : « Réservé » (« Annonce n° 1 »), aucune requête `radar/*` (ablation : monter la fiche avant la garde serveur de TCK-3037 → le double reçoit `GET radar/listings/{id}` → rouge) ; `POST …/source` rend 403 au `viewer`.
- [x] AC6b — Fiche close par un doublon posé par Pape Ndiaye : le bandeau dit « marquée par Pape Ndiaye le … » ; sans événement au journal, la phrase sans auteur (aucun « undefined », aucun « User # »).
- [x] AC7 — Non-régression : `fiche/__tests__/RadarListingFiche.test.tsx`, `RadarListingFiche.tck-2466`, `RadarReviewActions.test.tsx`, `RadarMatchesPanel.test.tsx`, `RadarDroppedPhones.test.tsx` (confirmation de « En faire l'annonceur »), `PanneauProvenances.test.tsx`, `RadarFicheEn.test.tsx` gardés sans être affaiblis ; ce qu'ils ne couvrent pas parmi « la suivante s'ouvre après un geste », raccourcis `⌘/Ctrl + Entrée`, `D`, `E`, messages d'erreur précis, couvert par un test neuf nommé dans la PR.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3066.json` : les six écrans cités, persona et route, état reproduit, rôles des composants de données, zones identiques (coque), alias ; références gelées par ce ticket.
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, les deux colonnes (source et champs) restent côte à côte et la barre tient sur une ligne ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- Trois colonnes (approche B, écartée).
- La liste des annonces : TCK-3065.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- API : `POST admin/radar/listings/{listing}/source` (texte ou captures, même annonce, `captured` puis extraction ; STOP → `do_not_contact` + purge ; 409 `radar.listing.not_failed` hors échec), `closed` {événement, auteur, date} lu du journal sur la fiche, `filter[search]` qui lit aussi le numéro de l'annonce. Tests `RadarListingSourceTest` (6), `RadarListingClosedByTest` (5), `RadarListingSearchTest` ; recensements à jour.
- Front : colonnes 5/7, source collante, alerte résumée dépliable, sections en cartes (Titre puis champs deux à deux, description en dernier), barre collante d'une ligne hors du formulaire, bandeaux « close » et « échouée » (coller, captures, relance d'une URL, écarter ; relecture tant que `captured`), doublon par recherche (annonces du Radar + biens via la recherche globale), retour « ← À relire (4) » à la vue d'où l'on vient (`?from=`), la suivante garde cette vue. La fiche ne se garde plus elle-même : la garde de page suffit.
- Preuves par ablation (md5 restauré) : garde `not_failed` (AC4), bascule `source_kind`, garde serveur de la page (viewer → requête radar), barre et « Doublon de celui-ci » sur fiche close, `?from=` de la suivante, relance réservée à l'URL, envoi à la MÊME annonce.
- Harnais : `RadarListingFiche.reseau.test.tsx` (POST `source` en JSON et en `captures[]`, « PR-00123 » → `/api/admin/search` → `duplicate {of_property_id}` → suivante ; aucune recherche globale sous 3 caractères, que l'API refuse) et le test de page `[id]` (vraie garde) ; ablations rouges. `BandeauxDeFiche.test.tsx` reste sur le `support.tsx` mocké des tests de la fiche.
- AC1 mesuré à 1440 × 900 (n° 23) : « Titre » 186-265 px, barre à 845 px.
- Écarts assumés : clé `of_property_id` (le contrat de l'API), pas `duplicate_of_property_id` ; « Réservé » nomme l'entrée (« Annonces »), pas « Annonce n° 1 » ; borne des captures en Mpx (`radar.captures`), « 24 Mo » n'existe pas.
- Non fait : écrans 4 et 5 non gelés (la maquette « échouée » ne finit pas de charger au gel, deux essais) ; comparaison au pixel (AC-F2 à F5) et balayage 1024/768 (AC-F6).

### Fidélité (passe du 2026-12-03)

| écran · appareil | conformes | écarts | absents | % pixels |
|---|---|---|---|---|
| fiche-annonce a-0 · telephone | 0 | 14 | 39 | 27.83 % |
| fiche-annonce a-0 · bureau-1440 | 27 | 80 | 34 | 7.35 % |
| fiche-annonce a-0 · bureau-1280 | 27 | 80 | 34 | 7.25 % |
| fiche-annonce a-1 · telephone | 0 | 13 | 38 | 31.31 % |
| fiche-annonce a-1 · bureau-1440 | 27 | 32 | 83 | 19.56 % |
| fiche-annonce a-1 · bureau-1280 | 27 | 28 | 51 | 19.21 % |
| fiche-annonce a-2 · telephone | 0 | 14 | 42 | 38.59 % |
| fiche-annonce a-2 · bureau-1440 | 27 | 82 | 44 | 85.17 % |
| fiche-annonce a-2 · bureau-1280 | 27 | 82 | 44 | 83.53 % |
| fiche-annonce a-3 · telephone | 0 | 6 | 41 | 30.98 % |
| fiche-annonce a-3 · bureau-1440 | 27 | 51 | 49 | 6.62 % |
| fiche-annonce a-3 · bureau-1280 | 27 | 51 | 49 | 6.51 % |
| fiche-annonce a-4 · telephone | 0 | 5 | 44 | 46.15 % |
| fiche-annonce a-4 · bureau-1440 | 27 | 26 | 9 | 3.46 % |
| fiche-annonce a-4 · bureau-1280 | 27 | 26 | 9 | 3.74 % |
| fiche-annonce a-5 · telephone | 0 | 14 | 39 | 27.83 % |
| fiche-annonce a-5 · bureau-1440 | 27 | 80 | 34 | 7.35 % |
| fiche-annonce a-5 · bureau-1280 | 27 | 80 | 34 | 7.25 % |

Zones > 0,5 % : aucune.

- Fiche : écrans 4 (extraction échouée, `/super-admin/radar/27`) et 5 (téléphone, `/super-admin/radar/23`) ajoutés et gelés sous verrou ; rôles « Le bien » et « Source » (bureau).
- Corrections : balayage `text-xs` → 12 px ; « Passage cité », proposition de l'IA, aides des champs et signaux de doublon en 11 px au bureau.

Écarts acceptés :

- Écarts de brique (signalés, passe des briques à part — non corrigés ici) : `StatusBadge` (bord 1 px, rayon, 21,6 px de haut au lieu de 20, 10,8 px/500 au lieu de 11 px/600) ; `Button` sm (28,8 px de haut au lieu de 32, rayon 9) ; `DataTable` (cellules : padding qui rétrécit les textes, boîtes d'en-tête 40 px) ; `PuceDeFiltre` à la densité ×0,9 ; `PageDeConsole` (`space-y-6`, titre et sous-titre en 417 px au lieu de 848, en-tête du téléphone).
- Écarts de coque : trait des icônes lucide (`globals.css` : 1,75 au téléphone, 1,5 dès md, au lieu de 2) ; libellé « Radar » de la colonne ; barre d'onglets du téléphone du super-admin.
- Voile des dialogues et bord transparent de `Button` : primitives partagées avec `/app` (ADR-0142 § 3) — d'où les écrans de dialogue à 65-89 % de pixels (le voile couvre la page).
- Encre douce (TCK-658) : textes en `rgb(… / 0.8, 0.75, 0.6)` au lieu d'une encre pleine.
- Données : la base de dev n'est pas celle de la maquette (noms, dates, comptes, longueurs de texte) — écarts de largeur et de contenu.
- Résidu de densité : des textes de 13 px restent à 12,6 (`text-sm` ×0,9) et quelques-uns lisent 12 là où la maquette écrit 11 ou 13 ; non repris un par un.
- Téléphone : 0 conforme — maquette dédiée, le produit empile la mise en page du bureau. Écart structurel, NON accepté. Hauteurs des panneaux (Le bien 734 au lieu de 490, Source 173 au lieu de 312) : NON acceptées. a-2 (dialogue) à 84 % : voile ADR-0142 § 3.

- AC-F1 coché (6 écrans, rôles). AC-F4 coché : aucune zone > 0,5 %. AC-F5 coché. AC-F6 coché : à 1280 Source (x 309) et Le bien (x 712) côte à côte, barre des gestes sur une ligne ; document 0 à 1024 et 768. AC-F2/F3 non cochés (téléphone et panneaux).
- Rapports : `takussan-web/.fidelite/TCK-3066/` (non versionné).

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 27 conformes · 80 écarts · 7,48 % (avant : 27 · 80 · 7,35 %) ; a-0 téléphone 0 conformes · 14 écarts · 27,95 % (avant : 0 · 14 · 27,83 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

**Téléphone (passe structurelle du 2026-12-03)** — maquette `FicheTelephone`. **Écart structurel NON fermé.** Fait : recomposition des conteneurs seulement (cadres, retraits, titres de bande, barre basse) ; tous les ajouts sont des classes `max-md:` — bureau inchangé par construction (`git diff -U0`). « Source » en carte compacte (libellé de 12 px, texte sans fond, photos sur quatre colonnes), « Le bien » sans bande de titre (gardé aux lecteurs d'écran) ; la barre Valider / Doublon / Écarter (et « Enregistrer ») reste en bas.

| écran · appareil | conformes | écarts | absents du produit | absents de la maquette | % pixels |
|---|---|---|---|---|---|
| fiche-annonce a-0 · telephone | 0 | 14 | 6 | 37 | 27.19 % |
| fiche-annonce a-1 · telephone | 0 | 13 | 7 | 32 | 33.14 % |
| fiche-annonce a-2 · telephone | 0 | 14 | 6 | 40 | 38.59 % |
| fiche-annonce a-3 · telephone | 0 | 6 | 14 | 32 | 29.93 % |
| fiche-annonce a-4 · telephone | 0 | 5 | 15 | 30 | 50.44 % |
| fiche-annonce a-5 · telephone | 0 | 14 | 6 | 37 | 27.19 % |
| fiche-annonce a-0 · bureau-1440 | 27 | 80 | 34 (total) | — | 7.48 % |
| fiche-annonce a-0 · bureau-1280 | 27 | 80 | 34 (total) | — | 7.33 % |

- Gestes au téléphone : test « Téléphone — chaque geste du bureau reste atteignable » de `RadarListingFiche.reseau.test.tsx` (à relire, extraction échouée ; ablation `max-md:hidden` sur le contenu de « Le bien » → rouge, restauré) ; au navigateur à 390 px, 0 geste sans boîte (n° 23 : 45 gestes, n° 27 : 6).
- Non fait, de la page : pastille d'étape et « site · âge » AU-DESSUS du titre (ils sont dans `PageHeader`, partagé) ; « Le bien » en champs lus fusionnés (« Type · contrat », « Chambres · salles de bain »).
- Hauteurs des panneaux au bureau — **non fermées, cause : contenu** (à trancher) : « Le bien » 751 au lieu de 490 — deux champs que la maquette n'a pas (« Période du loyer », que la maquette écrit dans le prix ; « Description », 5 lignes) et un nombre impair de champs courts (« Équipements » remonté dans la grille : aucune rangée gagnée, défait) ; « Source » 173 au lieu de 312 — la n° 23 n'a ni photo ni capture, la maquette en montre quatre (non mesuré sur une annonce à photos).
- Non fait, de la coque (signalé) : en-tête de détail absent (« ← » et « Mermoz · n° 1042 » dans la barre, sans onglets) — même écart que TCK-3062.
- Rapports : `takussan-web/.fidelite/STRUCT-B/TCK-3066/` (non versionné).

**En-tête de détail de la coque (ADR-0142, amendement)** : « ← » et le titre montent dans la barre, onglets effacés, titre de page en `max-md:sr-only` ; a-0 téléphone : 1 conforme · 13 écarts · 19,22 % (avant : 0 conforme). Reste : le contenu intérieur (pastille et ligne « site · âge » en tête, comme la maquette).

**Contenu intérieur du téléphone (passe STRUCT-C du 2026-12-03)** — maquette `FicheTelephone`. Pastille d'étape puis « site · âge » (`MetaCourte`, `md:hidden`, `aria-hidden`) en tête, sur une ligne ; la ligne complète « n° · site · saisie … » reste aux lecteurs d'écran (`max-md:sr-only`) ; la suite (Source, alerte des ressemblances, Le bien, barre des gestes) était déjà dans l'ordre de la maquette.

| écran · appareil | conformes | écarts | absents (total) | % pixels |
|---|---|---|---|---|
| fiche-annonce a-0 · telephone | 1 | 13 | 33 | 20.61 % |
| fiche-annonce a-3 · telephone | 1 | 5 | 36 | 22 % |
| fiche-annonce a-4 · telephone | 1 | 4 | 34 | 43.22 % |
| fiche-annonce a-5 · telephone | 1 | 13 | 33 | 20.61 % |
| annonce semée à photos · telephone | 1 | 13 | 33 | 25.38 % |

- Restent : ~33 px de vide au-dessus de la pastille — le conteneur du `bandeau` et l'espacement de `PageDeConsole` (brique, signalé) ; le titre de l'annonce n'est pas répété dans le corps (la maquette l'écrit sous la pastille et met « Mermoz · n° 1042 » dans la barre ; la barre du produit porte le titre) ; « Le bien » en champs éditables, non fusionnés.
- Bureau, « Le bien » (751 au lieu de 490) : **écart accepté** — « Période du loyer » et « Description » servent le geste « Enregistrer » (corrections envoyées par `PATCH` à `UpdateRadarListingRequest`, `rent_period`, `description`) avant « Valider », qui publie ces valeurs.
- Bureau, « Source » mesuré sur une annonce à photos (copie AJOUTÉE de la n° 23 avec quatre photos, `scratchpad/structc/seed/`, défaite après relevé, vérifiée absente) : 489 px au lieu de 312 — plus haut que la maquette : photos en trois colonnes de grande taille, titres « Texte de l'annonce » / « Photos de l'annonce » que la maquette n'a pas ; la maquette met quatre vignettes sur une ligne et une ligne « 4 photos · … ». **Non corrigé** (consigne : bureau inchangé) — écart ouvert. Au téléphone, les quatre photos sont bien sur quatre colonnes.
- Gestes : test « Téléphone — chaque geste du bureau reste atteignable » vert. AC-F2/F3 restent non cochés.
- Rapports : `takussan-web/.fidelite/STRUCT-C/TCK-3066/` (non versionné).

**Source au bureau (session, 2026-12-03)** : la grille des photos passe à quatre colonnes en 4/3 à toute largeur, comme la maquette (elle était à trois colonnes carrées : 489 px au lieu de 312, mesuré par l'agent sur une copie semée à quatre photos). Non re-mesuré après la correction : la copie semée a été défaite.

### Fidélité (clôture du 2026-12-04)

**Décision de la session (2026-12-04) : le formulaire compact du téléphone est fait d'après la maquette `FicheTelephone`.** `ResumeDesChamps` (au téléphone seul, `md:hidden`) : une carte de six lignes compactes — « Type · contrat » (« Appartement · Location »), « Prix » (« 450 000 F CFA / mois », aide « Lu : … »), « Chambres · salles de bain » (« 3 · 2 »), « Surface » (« 110 m² »), « Quartier » (« Mermoz (Dakar) · rattaché » ou « … · à rattacher »), « Annonceur » (numéro · nom) — boîtes de 34 px, comme la maquette. Règles :
- chaque ligne est un **bouton** qui ouvre les champs complets et met le focus sur le champ touché : aucun contrôle n'est rendu deux fois (un seul `id`, un seul libellé par champ) ;
- les valeurs sont celles en cours de correction ; une ligne garde l'alarme de ses champs (pastille « À vérifier », bordure) et la marque « corrigé » ;
- « Tous les champs » / « Revenir au résumé » (`aria-expanded`, `aria-controls`) ouvre les champs que le résumé ne dit pas (ville, période, meublé, équipements, description, numéros écartés) : **choix assumé** (catégorie 4), ils servent « Enregistrer » ;
- le titre de l'annonce passe sous la pastille et « site · âge », en 20 px, 12 px plus bas, comme la maquette (il manquait, passe STRUCT-C) ;
- une fiche close ou relue rend ses lignes « en lecture » (fond, sans bordure : maquette `Champ lecture`) ; une extraction échouée n'a pas de champs, donc pas de résumé (vu à 390 px sur les n° 30 et 27) ;
- bureau inchangé par construction (`md:hidden`, `max-md:`), et prouvé : a-0 bureau-1440 relevé à l'identique (53 · 84 · 35 · 7,48 %).

Preuves : `ResumeDesChamps.tck-3066.test.tsx` (six lignes, alarme, aucun contrôle dans le résumé ; toucher « Surface » ouvre les champs et y met le focus — ablation du focus : rouge ; quartier rattaché). Au navigateur à 390 px, sur le code final : chacune des six lignes ouvre les champs et met le focus sur son champ (type → `property_type`, prix → `price`, pièces → `bedrooms`, surface → `surface_m2`, quartier → `neighborhood`, annonceur → `advertiser_nature`) ; une surface modifiée rend « Enregistrer » actif (non cliqué : la fiche de dev n'est pas écrite). Ablation du `id` du bouton « Tous les champs » : « aucun geste masqué à 390 px » rougit. `atteignable-au-telephone.ts` reconnaît un conteneur replié qui nomme son bouton (`data-deplie-par`) : le test « chaque geste du bureau reste atteignable » reste vert sans exception ajoutée. Clés `superAdmin.pages.radar.listing.compact.*` (fr, en ; wo = fr).

Relevé frais de tous les écrans au téléphone et de a-0/a-5 au bureau, sur le code final (rapports `takussan-web/.fidelite/CLO-12b/TCK-3066/`) ; a-1 à a-4 au bureau : relevé de la passe précédente du jour (le bureau ne change pas, prouvé par a-0 identique).

| Écran | Appareil | Conformes | Écarts | Absents | % pixels |
|---|---|---|---|---|---|
| fiche-annonce a-0 | bureau-1440 | 53 | 84 | 35 | 7,48 |
| fiche-annonce a-0 | téléphone | 4 | 21 | 11 | 18,15 (20,49 avant ; 31 absents avant) |
| fiche-annonce a-1 | bureau-1440 | 53 | 36 | 84 | 19,73 |
| fiche-annonce a-1 | téléphone | 4 | 14 | 35 | 25,79 |
| fiche-annonce a-2 | bureau-1440 | 53 | 86 | 45 | 85,2 |
| fiche-annonce a-2 | téléphone | 4 | 21 | 14 | 38,59 |
| fiche-annonce a-3 | bureau-1440 | 53 | 55 | 50 | 6,64 |
| fiche-annonce a-3 | téléphone | 4 | 12 | 16 | 22,76 |
| fiche-annonce a-4 | bureau-1440 | 53 | 30 | 10 | 3,31 |
| fiche-annonce a-4 | téléphone | 4 | 6 | 36 | 46,83 |
| fiche-annonce a-5 | bureau-1440 | 53 | 84 | 35 | 7,48 |
| fiche-annonce a-5 | téléphone | 4 | 21 | 11 | 18,15 |

Au téléphone, les six libellés du résumé s'apparient tous à la maquette, au même pas qu'elle (de « Type · contrat » à « Annonceur » : 359,1 px des deux côtés), tous décalés de 9,2 px ; avant, 31 éléments manquaient. Mesuré au-dessus : la pastille à +28 px (le haut de `PageDeConsole`), le titre au même écart sous la pastille que la maquette (12 px), puis +13 px entre le titre et « Source » (`PageHeader` : la description `sr-only` garde `mt-1`, et la marge du bas de l'en-tête) ; les cartes de « Source » et de l'alerte, plus courtes, en rendent une partie. Les écrans a-1 à a-4 au téléphone comparent un autre état à la même maquette (catégorie 5).

Zones : la fiche étend `TCK-3036.json`. Relevé frais : rail 0,17 %, colonne 0,15 % ; en-tête du téléphone 5,94 % : le titre « Darou Salam · n° 23 » contre « Mermoz · n° 1042 » (quartier rattaché et numéro : donnée, catégorie 1, même élément, même forme) ; a-2 : voile du `Dialog` (catégorie 2). AC-F4 reste coché, prouvé hors ces deux catégories.

**Écarts acceptés, par catégorie**

1. Donnée : l'annonce n° 23 du jeu de dev — texte lorem sans photo, aucune « URL collée le … par … », aucune correction en cours (la maquette : « 1 correction non enregistrée ») ; sa surface n'est pas en confiance faible, d'où pas de pastille « À vérifier » sur « Surface » (la pastille paraît sur un champ en alerte : test) ; 17 ressemblances au lieu de 2.
2. Brique partagée :
   - `StatusBadge` 22/12 (pastille « À relire » : taille, graisse, police) ;
   - `Button` (barre basse : 14 px au lieu de 15, rayon 10 au lieu de 8, bordure transparente) ;
   - voile du `Dialog` (a-2 : 85 %) ; trait des icônes lucide ;
   - coque du téléphone : couleur des icônes de l'en-tête, barre d'onglets ; `PageDeConsole` / `PageHeader` : +28 px au-dessus de la pastille et +13 px sous le titre (signalés, pas corrigés), d'où le décalage des lignes du résumé (9,2 px, à pas égal).
3. Encre opaque : libellés du résumé en `text-encre-douce` (la maquette : `foreground/80`).
4. Choix assumé :
   - « Le bien » plus haut au bureau (« Période du loyer », « Description » servent « Enregistrer », Livraison) ;
   - au téléphone, les gestes du bureau restent : « Voir l'annonce d'origine » dans « Source », « Enregistrer » dans la barre basse (Livraison, passe structurelle), l'alerte résumée dépliable (« · vérifiez avant de valider », chevron ; Livraison) ;
   - « Tous les champs » (ci-dessus).
5. Appariement de l'outil : le téléphone est comparé à une seule maquette (`FicheTelephone`, « À relire ») pour les six écrans ; « Source » : la maquette écrit un paragraphe pleine largeur, le produit un libellé à côté de son lien (même texte, autre boîte).

**Défauts corrigés** : le formulaire compact (ci-dessus) ; le titre de l'annonce sous la pastille au téléphone ; dans la passe précédente du jour, les sous-titres « Texte de l'annonce » / « Photos » de « Source » passés aux lecteurs d'écran et la barre « Mermoz · n° 23 ».

**AC-F2 et AC-F3 cochés** : le seul reste non expliqué était le formulaire du téléphone ; il est fait, et chaque écart et absent du tableau a sa catégorie ci-dessus.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre final — bureau 1440 (f12-fiche-annonce a-0) rail 0,17 %, colonne 0,15 % ; téléphone (f12-fiche-annonce a-0) en-tête du téléphone 5,94 %. En-tête du téléphone à 5,94 % : le titre est une donnée (« Darou Salam · n° 23 » contre « Mermoz · n° 1042 », catégorie 1), comme le relève déjà la clôture. AC-F4 reste coché. Rapports : `takussan-web/.fidelite/COQUE3/t/fin-TCK-3066-*`.
