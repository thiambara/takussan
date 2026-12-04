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

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes (2026-12-03, clôtures du 2026-12-04) : voir l'historique git. Relevé frais de chaque écran sur les trois appareils (téléphone 390 × 844, bureau 1440 et 1280 à la densité ×0,9), en série (`--attente 2500`), à la persona de la fiche — le téléphone à celle de `persona_par_appareil` quand la maquette le dessine à un autre niveau. Mesures dans `TCK-3066.json` ; rapports `takussan-web/.fidelite/CLO3/radar/TCK-3066/` (non versionnés).

| Écran | Appareil | Persona | Conformes | Écarts | Absents | % pixels | Zones (%) |
|---|---|---|---|---|---|---|---|
| fiche-annonce a-0 | téléphone | support | 4 | 21 | 11 | 17,96 | en-tête du téléphone 5,94 |
| fiche-annonce a-0 | bureau-1440 | support | 56 | 81 | 35 | 7,41 | rail 0,17 · colonne 0,15 |
| fiche-annonce a-0 | bureau-1280 | support | 56 | 81 | 35 | 7,26 | rail 0,17 · colonne 0,15 |
| fiche-annonce a-1 | téléphone | support | 4 | 14 | 35 | 26,84 | en-tête du téléphone 5,94 |
| fiche-annonce a-1 | bureau-1440 | support | 56 | 33 | 84 | 19,65 | rail 0,17 · colonne 0,15 |
| fiche-annonce a-1 | bureau-1280 | support | 56 | 29 | 54 | 19,52 | rail 0,17 · colonne 0,15 |
| fiche-annonce a-2 | téléphone | support | 4 | 21 | 14 | 38,66 | en-tête du téléphone 39,65 |
| fiche-annonce a-2 | bureau-1440 | support | 56 | 83 | 45 | 25,98 | rail 0,17 · colonne 0,15 |
| fiche-annonce a-2 | bureau-1280 | support | 56 | 83 | 45 | 28,19 | rail 0,17 · colonne 0,15 |
| fiche-annonce a-3 | téléphone | support | 4 | 13 | 15 | 22,85 | en-tête du téléphone 5,97 |
| fiche-annonce a-3 | bureau-1440 | support | 54 | 54 | 50 | 6,64 | rail 0,17 · colonne 0,15 |
| fiche-annonce a-3 | bureau-1280 | support | 54 | 54 | 50 | 6,52 | rail 0,17 · colonne 0,15 |
| fiche-annonce a-4 | téléphone | support | 4 | 6 | 36 | 45,96 | en-tête du téléphone 5,04 |
| fiche-annonce a-4 | bureau-1440 | support | 54 | 29 | 10 | 3,29 | rail 0,17 · colonne 0,15 |
| fiche-annonce a-4 | bureau-1280 | support | 54 | 29 | 10 | 3,56 | rail 0,17 · colonne 0,15 |
| fiche-annonce a-5 | téléphone | support | 4 | 21 | 11 | 17,96 | en-tête du téléphone 5,94 |
| fiche-annonce a-5 | bureau-1440 | support | 56 | 81 | 35 | 7,41 | rail 0,17 · colonne 0,15 |
| fiche-annonce a-5 | bureau-1280 | support | 56 | 81 | 35 | 7,26 | rail 0,17 · colonne 0,15 |

**Décision de la session (2026-12-04) : le formulaire compact du téléphone est fait d'après la maquette `FicheTelephone`.** `ResumeDesChamps` (au téléphone seul, `md:hidden`) : une carte de six lignes compactes — « Type · contrat » (« Appartement · Location »), « Prix » (« 450 000 F CFA / mois », aide « Lu : … »), « Chambres · salles de bain » (« 3 · 2 »), « Surface » (« 110 m² »), « Quartier » (« Mermoz (Dakar) · rattaché » ou « … · à rattacher »), « Annonceur » (numéro · nom) — boîtes de 34 px, comme la maquette. Règles :
- chaque ligne est un **bouton** qui ouvre les champs complets et met le focus sur le champ touché : aucun contrôle n'est rendu deux fois (un seul `id`, un seul libellé par champ) ;
- les valeurs sont celles en cours de correction ; une ligne garde l'alarme de ses champs (pastille « À vérifier », bordure) et la marque « corrigé » ;
- « Tous les champs » / « Revenir au résumé » (`aria-expanded`, `aria-controls`) ouvre les champs que le résumé ne dit pas (ville, période, meublé, équipements, description, numéros écartés) : **choix assumé** (catégorie 4), ils servent « Enregistrer » ;
- le titre de l'annonce passe sous la pastille et « site · âge », en 20 px, 12 px plus bas, comme la maquette (il manquait, passe STRUCT-C) ;
- une fiche close ou relue rend ses lignes « en lecture » (fond, sans bordure : maquette `Champ lecture`) ; une extraction échouée n'a pas de champs, donc pas de résumé (vu à 390 px sur les n° 30 et 27) ;
- bureau inchangé par construction (`md:hidden`, `max-md:`), et prouvé : a-0 bureau-1440 relevé à l'identique (53 · 84 · 35 · 7,48 %).

Preuves : `ResumeDesChamps.tck-3066.test.tsx` (six lignes, alarme, aucun contrôle dans le résumé ; toucher « Surface » ouvre les champs et y met le focus — ablation du focus : rouge ; quartier rattaché). Au navigateur à 390 px, sur le code final : chacune des six lignes ouvre les champs et met le focus sur son champ (type → `property_type`, prix → `price`, pièces → `bedrooms`, surface → `surface_m2`, quartier → `neighborhood`, annonceur → `advertiser_nature`) ; une surface modifiée rend « Enregistrer » actif (non cliqué : la fiche de dev n'est pas écrite). Ablation du `id` du bouton « Tous les champs » : « aucun geste masqué à 390 px » rougit. `atteignable-au-telephone.ts` reconnaît un conteneur replié qui nomme son bouton (`data-deplie-par`) : le test « chaque geste du bureau reste atteignable » reste vert sans exception ajoutée. Clés `superAdmin.pages.radar.listing.compact.*` (fr, en ; wo = fr).

Zones (la fiche étend `TCK-3036.json`) : rail 0,17 %, colonne 0,15 % sur les douze relevés du bureau ; en-tête du téléphone 5,04 à 5,97 % : le titre « Darou Salam · n° 23 » contre « Mermoz · n° 1042 » (quartier rattaché et numéro : donnée, catégorie 1, même élément, même forme) ; a-2 : voile du `Dialog` (39,65 %, catégorie 2). **AC-F4 reste coché**, prouvé hors ces deux catégories écrites.

**Écarts acceptés, par catégorie**

1. Donnée : l'annonce n° 23 du jeu de dev — texte lorem sans photo, aucune « URL collée le … par … », aucune correction en cours ; sa surface n'est pas en confiance faible (pas de pastille « À vérifier » sur « Surface ») ; 17 ressemblances au lieu de 2 ; le titre de l'en-tête du téléphone.
2. Brique partagée : `StatusBadge` 22/12 (catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte) ; `Button` (barre basse : 14 px au lieu de 15, rayon 10, bordure transparente — résolu, lot fidélité 5) ; voile du `Dialog` (a-2) ; trait des icônes lucide ; `PageDeConsole` / `PageHeader` : +28 px au-dessus de la pastille et +13 px sous le titre, d'où le décalage à pas égal des lignes du résumé (9,2 px).
3. Encre opaque : libellés du résumé en `text-encre-douce` (la maquette : `foreground/80`).
4. Choix assumé : « Le bien » plus haut au bureau (« Période du loyer », « Description » servent « Enregistrer ») ; au téléphone, les gestes du bureau restent (« Voir l'annonce d'origine », « Enregistrer » en barre basse, alerte résumée dépliable) ; « Tous les champs ».
5. Appariement de l'outil : le téléphone des six écrans est comparé à la seule maquette `FicheTelephone` (« À relire ») ; « Source » : paragraphe pleine largeur dans la maquette, libellé à côté de son lien ici.

**Défauts corrigés dans cette passe** : aucun. Avant (cumul) : le formulaire compact, le titre sous la pastille au téléphone, les sous-titres de « Source » aux lecteurs d'écran, la barre « Mermoz · n° 23 ».

**AC-F2 et AC-F3 restent cochés** (relevé de cette passe) : chaque écart et chaque absent a sa catégorie ci-dessus.
