---
id: TCK-3062
title: "Radar · Fiche d'un annonceur au pixel : tête d'état et prochain geste, « À faire » d'abord, annonceur suivant de la file, sections vides retirées, accord confirmé dit à chaque niveau"
status: done
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3060, TCK-3061]
blocks: [TCK-3063]
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
tags: [front, console, super-admin, radar, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

En ouvrant un annonceur, le `support` lit **où il en est** et trouve **le prochain geste au premier écran** — lire et trancher une réponse, relancer, préparer le message, suivre la réclamation — puis passe à l'annonceur suivant de la même file sans revenir à la liste ([audit 12](../../../qa/audit-ux-2026-11/12-console-radar.md), chantier **B**, décisions **7a**, **3a**, **5a**).

## Contrat de données

**Lit** : `GET /api/admin/radar/advertisers/{id}` avec `state` et `publication_readiness` (TCK-3060) ; pour « Annonceur 2 sur 5 › », la file d'où l'on vient (`?queue=` de l'adresse, posé par TCK-3061) lue par `GET advertisers?filter[queue]=<file>&fields[radar_advertisers]=id` (même tri que la liste), **sans** nouvelle route. Sans `?queue=`, la file est `state.queue`. Au-delà d'une page : `N` est le `total` de la réponse, la position se cherche page par page à partir de la page portée par l'adresse (`?page=` de la file) ; si l'annonceur n'est plus dans la file (son issue vient d'être posée), « suivant » est le premier de la page qu'il occupait. Tranché à la rédaction : pas de route « suivant » côté API tant que les files restent sous quelques centaines d'annonceurs.
**Produit** : les gestes existants, inchangés (prise en charge, préparation, retouches, envoi manuel et par l'API, dépôt de réponse, issue, relance, « sans réponse », relance d'activation, délier le compte) — routes d'`admin-radar.php:49-62`, `128`, `138-139`.

**Gestes** : page sous `platform.radar.operate` ; « Publier pour lui › » et « Délier le compte » sous `<Geste geste="platform.radar.publish">` (aujourd'hui `RadarAdvertiserCard.tsx:181`, `:280`, à faire passer par `usePeutAgir`, TCK-3037).

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-f12-fiche-annonceur&a=a`, écrans « Réponse à lire (Moussa Diop, pris en charge) », « Dialogue « Issue du message » », « Relance due (Fatou Sarr) », « À contacter : message et aperçu (Awa Ndiaye) », « Accord confirmé, vu par le support », « Accord confirmé, vu par le super-admin », « Ne pas contacter (Cheikh Ba) », « Téléphone du support : trancher la réponse » ; fichiers `…/pages/console/f12-fiche-annonceur.tsx`, `f12-donnees.ts`, `f12-pieces.tsx` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- **Ligne du haut** : « ← <file> » (retour à la file d'où l'on vient, avec sa recherche et sa page) et « Annonceur 2 sur 5 › ».
- **Tête d'état** : nom, nature, numéro formaté ; prise en charge (« Prendre en charge » / « Vous le traitez jusqu'à 14:32 · Rendre ») ; phrase d'état (« ● Relance due depuis le 26 nov. · 1 annonce contactée · aucune réponse ») et **le prochain geste en bouton** (`state.next_action` : « Poser l'issue », « Préparer la relance », « Publier pour lui › » au `super_admin`, « Relancer la réclamation » au `support` — ce dernier rendu par TCK-3063).
- **« À faire » en premier**, selon l'état : la réponse (extrait, verdict de l'IA, numéro concordant, clauses retrouvées) et « Poser l'issue » ; la relance due ; la préparation ; sur un accord : « Accord confirmé le 20 nov. · réclamation attendue jusqu'au 20 déc. », « Lien de réclamation valable jusqu'au … · N jours », et la préparation résumée « 1 annonce prête sur 2 · la n° 1028 attend des photos » (`publication_readiness`, aux deux niveaux) ; au `support` : « L'annonceur publie lui-même par son lien ; sinon, un super-administrateur peut publier pour lui ».
- **Annonces** à cocher à côté (raisons de non-cochage gardées) ; **Identité** et **Historique** repliés avec leur compte ; **plus de section vide** (« Messages envoyés · Aucun message… » n'est plus rendue).
- « Nouveau message » n'apparaît que si une annonce est cochable ; clauses fixes grisées.
- Dépôt de réponse : le champ de fichiers stylé et traduit (plus de « Choose Files ») ; « Saisir l'issue » et « Déposer la réponse » hiérarchisés (correctif sans maquette, audit § 4 P3).
- **Téléphone (5a)** : lire la réponse et « Poser l'issue » en barre basse ; le reste lisible.
- Textes `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement. La phrase d'une action (famille 13, décision 9a) s'applique si elle est livrée avant ; sinon, les phrases d'aujourd'hui.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| « Relancer la réclamation » (support, accord confirmé) | absent jusqu'à TCK-3063 | donnée : geste inexistant dans l'API, amendement d'ADR requis |
| Noms, dates, verdicts de la maquette | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Conformité, rien ne se perd** (ADR-0077, ADR-0081 ; chaque point a un test, existant ou neuf) :
  - prise en charge **exclusive** ; ouvrir la fiche ne prend rien ; « Pape Ndiaye traite cet annonceur… Vous ne pouvez rien y préparer » ;
  - bandeau d'une réponse non tranchée : **rien ne se prépare ni ne part** tant qu'elle n'est pas tranchée ;
  - « Accord » n'est possible **qu'avec une réponse déposée** ; écarts du verdict → **motif obligatoire** ;
  - STOP en **double confirmation** (« Oui, c'est définitif ») ;
  - clauses fixes non modifiables ; « Enregistrez vos retouches : WhatsApp n'ouvre que le texte enregistré » ; brouillon bloqué ; envoi ambigu compté comme envoyé ;
  - historique = preuve : texte exact, version des clauses, auteur, canal, remise et motifs Meta, réponses déposées ;
  - relance d'activation (vues, demandes, crédits, « Prochaine relance possible le … ») ; relecture périodique pendant une vérification (30 s au plus après l'arrivée).
- **Le geste avant le lien**, trois niveaux : `super_admin` voit « Publier pour lui › » et « Délier le compte » ; `support` ne les voit pas ; `viewer` lit « Réservé » sans requête.
- **Pas de régression** : « Cet annonceur a demandé à ne plus être contacté (le …) » ; `RadarNav` retirée (colonne).

## Delta à produire

- [x] `RadarAdvertiserCard` réordonnée en tête d'état + « À faire » + colonnes ; panneaux existants réemployés (pas réécrits) ; sections vides retirées.
- [x] « ← <file> » et « Annonceur n sur N › » (adresse, lecture de la file).
- [x] Préparation résumée sur l'accord ; champ de fichiers stylé.
- [x] Références gelées de `console-f12-fiche-annonceur` a=a et fiche de fidélité.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — Pour chacun des quatre états (`reply_to_read`, `follow_up_due`, `to_contact`, `consented`), le bouton du prochain geste est le premier bouton d'action après la prise en charge dans l'ordre du document, et le bloc « À faire » précède « Annonces » et « Identité ».
- [x] AC2 — Arrivé par `?queue=follow_up` sur le 2ᵉ de 5 : « Annonceur 2 sur 5 › » mène au 3ᵉ, avec `?queue=follow_up` ; « ← À relancer » rétablit la file.
- [x] AC3 — **Accord, par niveau** : `super_admin` : « Publier pour lui › » rendu ; `support` : absent (ablation : retirer le `<Geste>` → le test du `support` rougit) et la phrase « … un super-administrateur peut publier pour lui » rendue ; les deux lisent « 1 annonce prête sur 2 ».
- [x] AC4 — Annonceur neuf sans message : aucune section « Messages envoyés » ni « … en attente d'une issue » dans le DOM.
- [x] AC5 — Réponse non tranchée : « Préparer le message » et « J'ai envoyé » ne sont pas offerts ; le bandeau est rendu (test existant gardé).
- [x] AC6 — `viewer` : « Réservé », aucune requête `radar/*` ; ablation : monter la fiche avant la garde de page (serveur et client, TCK-3037) → le double reçoit `GET radar/advertisers/{id}` → rouge.
- [x] AC7 — Non-régression conformité, **chaque point couvert par un test nommé dans la PR** — existant (`annonceur/__tests__/RadarAdvertiserCard.test.tsx`, `RadarReplyAndVerdict.test.tsx`, `RadarEnvoiApi.tck-2426.test.tsx`, `RadarEtatDeRemise.tck-2437.test.tsx`, `RadarMotifEchecRemise.tck-2444.test.tsx`, `ApercuMessageDemande.tck-2471.test.tsx`, `RelanceActivation.test.tsx`), gardé sans être affaibli, **ou neuf** s'il n'existe pas : prise en charge exclusive (fiche d'un autre opérateur : rien ne se prépare) ; motif obligatoire quand le verdict ne va pas dans le sens d'un accord ; « Accord » refusé sans réponse déposée ; STOP en double confirmation ; brouillon bloqué ; envoi ambigu compté comme envoyé.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3062.json` : les huit écrans cités, persona et route, état reproduit, rôles des composants de données, zones identiques (coque), alias ; références gelées par ce ticket.
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, « À faire » et « Annonces » restent côte à côte ; sous 1280, « Annonces » passe dessous ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- « Relancer la réclamation » : TCK-3063.
- La fiche en conversation (décision 7b, écartée).
- La page de publication : TCK-3068.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- Fiche réordonnée (`RadarAdvertiserCard`) : ligne du haut (`TeteDEtat.LigneDuHaut`), tête (nom, nature · numéro formaté, prise), phrase d'état + prochain geste (`state.next_action` → « Poser l'issue » ouvre LE dialogue du message, « Préparer la relance » / « Classer sans réponse », « Publier pour lui › » sous `<Geste>` seul), « À faire » par état avant « Annonces » (côte à côte dès `xl`), Identité / Historique repliés (`<details>`), sections vides retirées ; `AccordConfirme` (accord, lien, phrase du support, « 1 annonce prête sur 2 · la n° … attend des photos ») ; place de TCK-3063 gardée. Téléphone : le même bouton en barre basse.
- Restes de 3061 : la liste passe `q` et `page` (`hrefDeLaFiche`), la page serveur relit `searchParams` (prop `vue`) ; `position.ts` cherche la place page par page (`fields[radar_advertisers]=id`, même `per_page` partagé : `PAR_PAGE_DES_FILES`). Pastille : `relire()` invalidait déjà `radarKeys.all` (la clé de la coque y est) — prouvé par test.
- Champ de fichiers traduit (« Choisir des captures »), « Déposer la réponse » en second plan ; `message.replyPending` ne cite plus la section supprimée.
- Tests : `FicheParEtat.tck-3062.test.tsx` (19, harnais), `[id]/__tests__/page.test.tsx` (+2) ; AC7 = existants gardés : prise d'un autre (`RadarAdvertiserCard.test` « prise par un autre » + neuf « Poser l'issue fermé »), motif (`RadarReplyAndVerdict` 258, 285), accord sans réponse (361), STOP double (375), brouillon bloqué (`RadarAdvertiserCard.test` 445, 462), envoi ambigu (`RadarEtatDeRemise` 87, 129). Assertions changées : STOP → « Préparer le message » absent (était grisé) ; viewer → « Réservé » ; lien de la liste avec `q`/`page`.
- Ablations rouges puis restaurées (md5) : `<Geste>` neutralisé (support), garde client retirée (viewer : lectures), garde serveur retirée, invalidation restreinte à la fiche (pastille), fermeture de « Poser l'issue » (prise d'un autre), fermeture de la relance (réponse non tranchée), page suivante non lue (position).
- Fidélité : 24 références gelées (8 écrans × 3), fiche `TCK-3062.json`. Mesuré a-0 bureau-1440 : 40 conformes · 21 écarts · 31 absents · 12,75 % ; a-0 téléphone : 0 · 12 · 31 · 29,07 % (la maquette dessine un écran sans coque). AC-F1 à F5 non cochés : 2 couples sur 24, écran STOP non reproduit (aucun annonceur STOP dans le jeu de dev). AC-F6 : `debordementX = 0` à 1024, 768, 1280 (côte à côte à 1280, capture).
- Écarts : prise en charge par `BandeauPriseEnCharge` (phrases existantes) ; prochain geste fermé sans prise (l'API exige la prise pour préparer) ; « Relancer la réclamation » absent (TCK-3063).

### Fidélité (passe du 2026-12-03)

| écran · appareil | conformes | écarts | absents | % pixels |
|---|---|---|---|---|
| fiche-annonceur a-0 · telephone | 0 | 12 | 31 | 29.85 % |
| fiche-annonceur a-0 · bureau-1440 | 53 | 29 | 40 | 12.93 % |
| fiche-annonceur a-0 · bureau-1280 | 53 | 29 | 40 | 13.02 % |
| fiche-annonceur a-2 · telephone | 0 | 7 | 46 | 19.61 % |
| fiche-annonceur a-2 · bureau-1440 | 53 | 28 | 37 | 5.33 % |
| fiche-annonceur a-2 · bureau-1280 | 53 | 28 | 37 | 5.72 % |
| fiche-annonceur a-3 · telephone | 0 | 7 | 46 | 16.92 % |
| fiche-annonceur a-3 · bureau-1440 | 53 | 33 | 39 | 7.34 % |
| fiche-annonceur a-3 · bureau-1280 | 53 | 33 | 39 | 7.93 % |
| fiche-annonceur a-4 · telephone | 0 | 7 | 36 | 18.23 % |
| fiche-annonceur a-4 · bureau-1440 | 54 | 28 | 35 | 6.06 % |
| fiche-annonceur a-4 · bureau-1280 | 54 | 28 | 34 | 6.5 % |
| fiche-annonceur a-5 · telephone | 0 | 7 | 46 | 19.57 % |
| fiche-annonceur a-5 · bureau-1440 | 57 | 31 | 41 | 5.38 % |
| fiche-annonceur a-5 · bureau-1280 | 57 | 31 | 39 | 5.73 % |
| fiche-annonceur a-6 · telephone | 0 | 7 | 42 | 23.05 % |
| fiche-annonceur a-6 · bureau-1440 | 52 | 19 | 29 | 3.69 % |
| fiche-annonceur a-6 · bureau-1280 | 52 | 19 | 29 | 3.84 % |
| fiche-annonceur a-7 · telephone | 0 | 12 | 31 | 29.85 % |
| fiche-annonceur a-7 · bureau-1440 | 53 | 29 | 40 | 12.93 % |
| fiche-annonceur a-7 · bureau-1280 | 53 | 29 | 40 | 13.02 % |

Zones > 0,5 % : console-f12-fiche-annonceur a-0 telephone : en-tête du téléphone 6.4 %; console-f12-fiche-annonceur a-2 telephone : en-tête du téléphone 6.4 %; console-f12-fiche-annonceur a-3 telephone : en-tête du téléphone 6.4 %; console-f12-fiche-annonceur a-4 telephone : en-tête du téléphone 6.4 %; console-f12-fiche-annonceur a-5 bureau-1280 : colonne 0.55 %; console-f12-fiche-annonceur a-5 bureau-1440 : colonne 0.55 %; console-f12-fiche-annonceur a-5 telephone : en-tête du téléphone 6.4 %; console-f12-fiche-annonceur a-6 telephone : en-tête du téléphone 6.4 %; console-f12-fiche-annonceur a-7 telephone : en-tête du téléphone 6.4 %.

- Corrections : titre « À faire » en `text-onglet` (14 px) ; balayage `text-xs` → 12 px (cf. TCK-3061) ; verdict de l'IA (confiance, vérifié par…, clauses manquantes) en 13 px au bureau.
- Écran 6 (STOP) : relevé sur un annonceur semé puis défait (`do_not_contact_at`, un message `stop`) ; aucune donnée existante touchée.
- Non relevé : écran 1 (dialogue « Poser l'issue ») — la prise en charge de Moussa Diop a expiré en dev, le geste est désactivé ; le dialogue est prouvé par `FicheParEtat.tck-3062.test.tsx`.

Écarts acceptés :

- Écarts de brique (signalés, passe des briques à part — non corrigés ici) : `StatusBadge` (bord 1 px, rayon, 21,6 px de haut au lieu de 20, 10,8 px/500 au lieu de 11 px/600) ; `Button` sm (28,8 px de haut au lieu de 32, rayon 9) ; `DataTable` (cellules : padding qui rétrécit les textes, boîtes d'en-tête 40 px) ; `PuceDeFiltre` à la densité ×0,9 ; `PageDeConsole` (`space-y-6`, titre et sous-titre en 417 px au lieu de 848, en-tête du téléphone).
- Écarts de coque : trait des icônes lucide (`globals.css` : 1,75 au téléphone, 1,5 dès md, au lieu de 2) ; libellé « Radar » de la colonne ; barre d'onglets du téléphone du super-admin.
- Voile des dialogues et bord transparent de `Button` : primitives partagées avec `/app` (ADR-0142 § 3) — d'où les écrans de dialogue à 65-89 % de pixels (le voile couvre la page).
- Encre douce (TCK-658) : textes en `rgb(… / 0.8, 0.75, 0.6)` au lieu d'une encre pleine.
- Données : la base de dev n'est pas celle de la maquette (noms, dates, comptes, longueurs de texte) — écarts de largeur et de contenu.
- Résidu de densité : des textes de 13 px restent à 12,6 (`text-sm` ×0,9) et quelques-uns lisent 12 là où la maquette écrit 11 ou 13 ; non repris un par un.
- Téléphone : 0 conforme — la maquette dessine une fiche dédiée au téléphone, le produit empile la mise en page du bureau sous la coque. Écart structurel, NON accepté. Zone « en-tête du téléphone » 6,4 % : `PageDeConsole` (brique). `BandeauPriseEnCharge` : « Personne ne traite cet annonceur » (donnée expirée).

- AC-F1 coché (8 écrans, rôles, motif écrit pour l'écran 1). AC-F5 coché. AC-F6 déjà coché. AC-F2/F3 non cochés (téléphone structurel, briques). AC-F4 non coché (en-tête du téléphone 6,4 %, colonne 0,55 %).
- Rapports : `takussan-web/.fidelite/TCK-3062/` (non versionné).

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 53 conformes · 29 écarts · 13 % (avant : 53 · 29 · 12,93 %) ; a-0 téléphone 0 conformes · 12 écarts · 29,85 % (avant : 0 · 12 · 29,85 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

**Téléphone (passe structurelle du 2026-12-03)** — maquette `ReponseTelephone`. **Écart structurel NON fermé.** Fait : recomposition des conteneurs seulement (cadres, retraits, titres de bande, barre basse) ; tous les ajouts sont des classes `max-md:` — bureau inchangé par construction (`git diff -U0`). Tête d'état en ligne sans cadre, « À faire » sans cadre ni bande de titre (titre gardé aux lecteurs d'écran), prochain geste en barre basse.

| écran · appareil | conformes | écarts | absents du produit | absents de la maquette | % pixels |
|---|---|---|---|---|---|
| fiche-annonceur a-0 · telephone | 0 | 12 | 8 | 24 | 31.61 % |
| fiche-annonceur a-2 · telephone | 0 | 7 | 13 | 35 | 20.4 % |
| fiche-annonceur a-3 · telephone | 0 | 7 | 13 | 35 | 17.36 % |
| fiche-annonceur a-4 · telephone | 0 | 7 | 13 | 26 | 27.95 % |
| fiche-annonceur a-5 · telephone | 0 | 7 | 13 | 35 | 29.1 % |
| fiche-annonceur a-7 · telephone | 0 | 12 | 8 | 24 | 31.61 % |

- Gestes au téléphone : test « Téléphone — chaque geste du bureau reste atteignable » de `FicheParEtat.tck-3062.test.tsx` (5 états × niveaux ; ablation `max-md:hidden` sur « À faire » → 4 rouges, restauré au md5) ; au navigateur à 390 px, 0 geste sans boîte (annonceurs 6, 8, 14).
- Non fait, de la page : la carte « Verdict de l'IA » et ses trois contrôles, la réponse en citation de 17 px, « Annonce couverte » en carte, « Historique » à chevron bas — leur contenu vit dans `SuiviMessage`, `ReponseVerdict`, `ListeAnnonces`, `HistoriqueMessages`, non recomposés. La prise en charge (« Vous le traitez jusqu'à… ») n'est pas une ligne sous l'état : `BandeauPriseEnCharge` reste dans l'en-tête de page. a-0 n'est pas reproduit (prise de Moussa Diop expirée ; un annonceur neuf avec prise vivante n'a pas été semé).
- Non fait, de la coque (signalé) : **la coque de la console ne sait pas rendre un en-tête de détail** — `EnTeteDeConsole` ne prend qu'un `titre`, `DeclarerEnTete` ne fait rien sous `/super-admin` (seul `/app`, `EnTeteMobile`, le sait). « ← » et le nom ne montent pas dans la barre, les onglets restent : ~90 px de décalage, barre basse 64 px plus haut, « absents de la maquette » (onglets, titre de coque).
- Les huit écrans du téléphone de la maquette sont le même (`ReponseTelephone`) : a-2 à a-5 comparent un autre état. Écrans 1 et 6 non relevés (motifs ci-dessus).
- Rapports : `takussan-web/.fidelite/STRUCT-B/TCK-3062/` (non versionné).

**En-tête de détail de la coque (ADR-0142, amendement)** : « ← » et le nom de l'annonceur montent dans la barre, onglets effacés, nom de page en `max-md:sr-only`. Reste : le contenu intérieur du téléphone (carte Verdict de l'IA, réponse en citation, « Annonce couverte »).

**Contenu intérieur du téléphone (passe STRUCT-C du 2026-12-03)** — maquette `ReponseTelephone`. Tout en `max-md:` (bureau inchangé : `git diff` ne retire ni ne modifie aucune classe hors `max-md:`, sauf l'extraction du chevron en constante, identique). `ReponseVerdict` : sous `md`, blocs aplatis (`contents`) et réordonnés — carte de la réponse (date en tête, citation en 17 px `text-titre-court`, fond `warning/5`), puis carte « Verdict de l'IA » (titre visible au téléphone seul, pastille, confiance en 13 px dessous, contrôles en 14 px) ; le reste (transcription, captures, confirmation) après. `SuiviMessage` sans cadre, « Réponse de l'annonceur » aux lecteurs d'écran, en-tête du message et relance après le geste. `ListeAnnonces` en lignes sans cadre (libellé 12 px, titre 15 px, méta 13 px) ; replis Identité / Historique à chevron bas, à droite.

| écran · appareil | conformes | écarts | absents (total) | % pixels |
|---|---|---|---|---|
| fiche-annonceur a-0 · telephone | 4 | 10 | 19 | 40.23 % |
| fiche-annonceur a-2 · telephone | 4 | 4 | 38 | 20.13 % |
| fiche-annonceur a-3 · telephone | 4 | 4 | 36 | 17.28 % |
| fiche-annonceur a-4 · telephone | 4 | 4 | 26 | 28.02 % |
| fiche-annonceur a-5 · telephone | 4 | 4 | 31 | 29.35 % |

- Le % de pixels de a-0 MONTE (30,6 → 40,2) alors que l'ordre et la forme des cartes rejoignent la maquette : la prise de Moussa Diop a expiré en dev, « Personne ne traite… / Prendre en charge » et le bandeau « réponse non tranchée » (absents de la maquette) décalent tout de ~300 px ; la donnée diffère (numéro illisible, clauses 0, pas « 4 sur 4 »).
- Restent (non fermés) : la prise en charge en ligne sous l'état (`BandeauPriseEnCharge` vit dans `PageHeader`, brique) ; « Annonceur n sur N » en tête au lieu d'être dans cette ligne ; contrôles du verdict sans pastille ✓ (un contrôle peut être négatif) ; le second « Poser l'issue » de `SuiviMessage` (geste, reste visible) ; bandeau « réponse non tranchée » gardé (information).
- Gestes : `FicheParEtat.tck-3062.test.tsx` « Téléphone — chaque geste du bureau reste atteignable » vert. AC-F2/F3/F4 restent non cochés (écarts ci-dessus).
- Rapports : `takussan-web/.fidelite/STRUCT-C/TCK-3062/` (non versionné).

### Fidélité (clôture du 2026-12-04)

Relevé frais sur des annonceurs **semés neufs** pour chaque état absent du jeu de dev (réponse à lire avec prise, à contacter avec message préparé, accord confirmé avec prise, STOP), ajoutés puis défaits (compte final : 0 ligne restante). Densité ×0,9 au bureau.

| Écran | Appareil | Conformes | Écarts | Absents | % pixels |
|---|---|---|---|---|---|
| a-0 réponse à lire | téléphone | 5 | 15 | 15 | 17,41 (40,23 avant) |
| a-0 | bureau-1440 | 61 | 31 | 27 | 7,02 (12,74 avant) |
| a-0 | bureau-1280 | 61 | 31 | 27 | 7,37 |
| a-1 dialogue d’issue (case cochée) | bureau-1440 | 61 | 40 | 34 | 83,72 (88 avant ; voile) |
| a-1 | bureau-1280 | 61 | 40 | 34 | 82,49 |
| a-2 relance due | bureau-1440 | 55 | 26 | 37 | 5,09 |
| a-2 | bureau-1280 | 55 | 26 | 35 | 5,57 |
| a-3 à contacter | bureau-1440 | 58 | 30 | 23 | 17,28 (aperçu plus long) |
| a-3 | bureau-1280 | 58 | 30 | 23 | 16,34 |
| a-4 accord, support | bureau-1440 | 56 | 30 | 27 | 6,04 |
| a-4 | bureau-1280 | 56 | 30 | 27 | 6,43 |
| a-5 accord, super-admin | bureau-1440 | 59 | 32 | 31 | 5,63 |
| a-5 | bureau-1280 | 59 | 32 | 31 | 6 |
| a-6 STOP | bureau-1440 | 54 | 17 | 27 | 3,76 |
| a-6 | bureau-1280 | 54 | 17 | 27 | 3,74 |
| a-7 téléphone du support | téléphone | 5 | 15 | 15 | 16,47 |

Le téléphone de a-1 à a-6 n'est pas jugé : la maquette compare chaque état au même téléphone (la réponse à lire). Toutes les mesures sont dans `TCK-3062.json`. a-0 et a-1 re-relevés après la case d'attestation, sur un annonceur « réponse à lire » semé neuf puis défait (0 ligne restante), rapports `takussan-web/.fidelite/CLO-12b/TCK-3062/` ; le perturbateur de a-1 ouvre le dialogue et **coche la case**, comme la maquette la dessine.

**Écarts acceptés, par catégorie**

1. Donnée : noms, numéros, dates avec l'année, « Annonceur n sur N », et les phrases de préparation (« la n° 57 attend des photos, son quartier »).
2. Brique partagée :
   - pastilles 22/12 au lieu de 20/11 (ADR-0142) ;
   - voile et placement du `Dialog` (centré, alors que la maquette le pose à 72 px du haut) ;
   - bordure transparente de `Button` sur « Poser l’issue » ;
   - coque du téléphone : marge haute de 24 px au lieu de 16, couleur des icônes de recherche et de menu, « barre d’onglets » ;
   - `PageHeader` garde `mt-1` sous un titre `sr-only`.
   - la case d'attestation est `ui/Checkbox` (18 px, coche de 12,6 px au trait 2,5 ; la maquette : 16 px, coche de 10,8 au trait 3).
   - La coque et `PageHeader` sont signalés, pas corrigés.
3. Encre opaque : encres translucides de la maquette.
4. Choix assumé :
   - transcription, captures, dépôt, « Saisir l’issue » et relance restent sous la réponse au téléphone (Livraison STRUCT-C ; Contraintes : « historique = preuve », gestes inchangés) ;
   - la case de l'annonce contactée reste décochée (raisons de non-cochage gardées) ;
   - l'aperçu du message de a-3 (panneau `ApercuMessage` réemployé, delta) ;
   - la description du dialogue (son nom accessible).
5. Appariement de l'outil :
   - le téléphone de a-1 à a-6 (même maquette pour tous les états) ;
   - les contrôles « Numéro concordant » et « Clauses retrouvées » au bureau : la largeur du nœud s'arrête au texte dans la maquette et à la ligne ici ;
   - a-1 : la phrase de la case n'est pas appariée — elle nomme l'annonce du message semé (« n° 61 ») et non « n° 1036 » (donnée), la clé de texte diffère ;
   - a-1 : les coches `lucide-check` s'apparient dans l'ordre (la coche de la case avec celle de « Numéro concordant », etc.) : celle de 461,6 × 482,8 sort « absente du produit » alors que la case porte la sienne (vu : `coche:true`, coche à 477,9 × 632,7, dialogue centré).

**Défauts corrigés**

- Prise en charge :
  - au bureau, dans une pastille (« Vous le traitez jusqu’à 14:32 · Rendre ») ;
  - au téléphone, en ligne sous la phrase d'état, avec « Annonceur n sur N » (`BandeauPriseEnCharge` `forme`, `PositionDansLaFile`).
- La ligne du haut ne double plus la position au téléphone.
- Réponse en tête au téléphone et au bureau : citation encadrée, « Reçue par WhatsApp », titre « Verdict de l’IA » à toutes les tailles.
- Contrôles du verdict :
  - pastilles ✓ / ⚠ ;
  - « Aucune discordance » ;
  - « (jugé par le code) » masqué au téléphone ;
  - la confiance s'affiche « confiance élevée ».
- La note « réponse non tranchée » quitte le bandeau du haut et vient en pied de « À faire » quand l'état est « réponse à lire ».
- Suivi du message :
  - plus de cadre ;
  - l'en-tête « Envoyé le … » et la relance passent après la réponse quand il y en a une.
- « Annonces (n) » au bureau : barre de titre de 44 px, lignes séparées par un filet, titres en 13 px.
- La barre de titre « À faire » et le résumé font 44 px.
- La barre basse du téléphone se cale sur la forme de détail de la coque.
- Préparation du message (« À contacter ») : la langue et le compte sur une ligne, le geste sous un filet, sans titre en double.
- Dialogue d'issue :
  - 560 px ;
  - titre daté ;
  - la réponse citée ;
  - les issues en une seule liste à filets ;
  - « proposé d’après le verdict de l’IA » ;
  - le bouton nomme l'issue (« Poser l’issue « Accord » »).

**Zones identiques (AC-F4, coché)** — rail 0,09 à 0,17 %, colonne 0,15 %, en-tête du téléphone 0,01 % (a-0, a-7) : partout ≤ 0,5 % où l'écran se compare. Hors compte : a-1 (voile du `Dialog`, catégorie 2) et le téléphone de a-2 à a-6 (4,1 à 4,8 % : l'en-tête porte le nom d'un autre annonceur que la maquette unique, catégorie 5).

**Décision de la session (2026-12-04) : la case d'attestation du dialogue d'issue est implémentée.** Poser une issue débloque ou bloque les envois et peut mener à une publication ; la maquette validée par le porteur la dessine. Règles retenues :
- elle paraît dès qu'une réponse est déposée et qu'une issue est choisie ; sans réponse déposée, il n'y a rien à attester : pas de case (« Sans réponse », « Refus », STOP sans réponse restent posables) ;
- sa phrase dit ce que l'issue choisie affirme : pour « Accord », « J'ai lu la réponse : elle accepte les clauses du message pour l'annonce n° 1036 » (les annonces du message, au pluriel s'il y en a plusieurs) ; pour les autres issues, une phrase propre (« … l'annonceur pose une question, sans donner son accord. ») ;
- « Poser l'issue … » reste désactivé tant qu'elle n'est pas cochée ; elle se décoche à chaque ouverture et à chaque changement d'issue ;
- garde-fou **du seul écran**, non doublé côté API : ADR-0077 et ADR-0081 inchangés (écrit dans le docblock de `DialogueIssue`).

La case est celle de la partie connectée (`ui/Checkbox`, coche lucide), le libellé l'enveloppe et en est la cible. Preuves : `RadarReplyAndVerdict.test.tsx` — « l'attestation de lecture : … fermé tant qu'elle n'est pas cochée, décochée au changement d'issue et à chaque ouverture » (fermer puis rouvrir) et « sans réponse déposée, rien à attester » ; ablation (retrait de la condition du bouton) : rouge. Les tests qui posent une issue cochent la case (`FicheParEtat.tck-3062`, `RadarEnvoiApi.tck-2426`, `RadarReplyAndVerdict`), aucune assertion relâchée. Clés `superAdmin.pages.radar.advertiser.outcome.attestation.*` (fr, en ; wo = fr).

**AC-F2 et AC-F3 cochés** : le seul reste non expliqué était la case ; elle est là, et chaque écart et absent du tableau a sa catégorie ci-dessus. AC-F4 reste coché (relevé frais : rail 0,17 %, colonne 0,15 %, en-tête du téléphone 0,01 % sur a-0 ; a-1 hors compte, voile du `Dialog`).

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (f12-fiche-annonceur a-0) rail 0,17 %, colonne 0,15 % ; téléphone (f12-fiche-annonceur a-0) en-tête du téléphone 0,01 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3062-*`.
