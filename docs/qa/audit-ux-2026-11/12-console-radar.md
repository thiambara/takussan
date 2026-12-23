# Famille 12 — Console `/super-admin` : le Radar

> Audit du 2026-12-03 sur `docs/audit-console-super-admin` (2006cf23f, arbre de `dev`). Méthode,
> sévérités et limites : [README](README.md). Bureau 1440 × 900, téléphone 390 × 844 tactile, Chrome
> jetable par opérateur (jeton émis par la vraie connexion, langue `fr`), `next dev`.
> Opérateurs : `super@takussan.sn` (`super_admin`), `support@audit.takussan.sn` (`support`),
> `viewer@audit.takussan.sn` (`viewer`). Captures : `scratchpad/audit-console/captures/f12/`
> (non versionnées).

> **Cadre fixé par la famille 08** ([08-console-coque-et-accueil.md](08-console-coque-et-accueil.md),
> « Retenu par le porteur (2026-12-03) ») et écrit en
> [ADR-0142](../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) :
> coque **c** (Lin, rail de six familles + colonne de la famille active, niveau affiché, « Aller à »,
> densité ×0,9, lignes de 40 px) ; décision **8a** : le Radar est **une famille à part entière**, ses
> cinq espaces (Annonces · Annonceurs · Cibles · Collecte · Observatoire) dans la colonne ; décision
> **9a** : l'onglet « Radar » dans la barre du téléphone du `support`. Les constats de la coque
> (bouton flottant « Messagerie », colonne de 33 entrées, refus rouges) ne sont **pas recomptés** ici.

**Qui vient ici, et pour quoi.** Le Radar est l'outil de **prospection** de Takussan
([ADR-0077](../../adr/0077-le-radar.md)) : il repère les annonces publiées ailleurs (Expat-Dakar,
CoinAfrique, Facebook, WhatsApp), en lit les champs avec l'IA, rapproche les doublons, puis fait
démarcher l'annonceur pour obtenir son **accord prouvé** et publier ses biens sur Takussan. C'est
le principal moteur d'offre d'une plateforme qui n'a que 4 agences : chaque accord obtenu, ce sont
des biens en ligne et, souvent, un compte d'annonceur qui deviendra client.

- **`support`** (Pape Ndiaye, chargé de support) : **son outil de la journée**, au bureau. Le matin,
  il colle les annonces repérées (URL, texte, captures), **relit** ce que l'IA a lu (type, prix,
  quartier, téléphone), tranche doublon ou écart, puis passe aux **annonceurs** : il prend en
  charge, coche les annonces, prépare le message d'accord (clauses fixes), l'envoie par WhatsApp,
  **dépose ou lit la réponse**, pose l'issue (accord, refus, STOP, question, sans réponse), relance
  à l'échéance. Gestes `platform.radar.operate` (ADR-0047). Il **lit** sans les régler les cibles, la
  collecte et l'observatoire.
- **`super_admin`** (Mariama Diallo) : il règle ce que le Radar cherche (cibles, demande tirée des
  recherches sans résultat, sites collectés : allumer, fréquence, pages, portée) et **publie** pour
  l'annonceur (« Publier pour lui », sous mandat), délie un compte, défait une révision de l'IA.
  Gestes `platform.radar.publish`. Il lit l'observatoire pour décider où prospecter.
- **`viewer`** : aucune entrée, aucun geste. Par URL, chaque page rend un refus propre (§ Transversal).

**La mesure de succès de la famille** : (1) le `support` sait **en arrivant** ce qui attend son geste
aujourd'hui (annonces à relire, réponses reçues à lire, relances dues, annonces laissées par la
publication automatique), du plus urgent au moins urgent ; (2) **un annonceur qui a répondu « oui »
est vu dans l'heure** ; (3) il traite une file **à la chaîne** (relire → suivante ; annonceur →
suivant) sans perdre son filtre ; (4) aucun bouton ne lui est tendu qu'il ne peut pas suivre ; (5) le
super-admin voit d'un coup d'œil si la collecte tourne et ce qu'elle rapporte.

**Limites de l'environnement relevées**

- **Le Radar était vide** : 0 annonce, 0 annonceur, 0 cible, 0 passage de collecte (2 sites en base,
  éteints ; réglage de la demande éteint). Les **états vides** ont été capturés d'abord pour les trois
  niveaux (`captures/f12/vide-*`). Puis **un jeu de test a été créé** par les fabriques de l'API
  (script `scratchpad/audit-console/f12-seed.php`) : 11 annonces (à relire, relues, contactées,
  accord reçu, échouée, doublon), 5 annonceurs (Awa Ndiaye à contacter, Moussa Diop en attente
  **avec une réponse reçue non tranchée**, Fatou Sarr à relancer, Ibrahima Fall avec accord confirmé,
  Cheikh Ba « ne pas contacter »), 2 cibles. **Il a été supprimé à la fin** par identifiants
  (`f12-purge.php`) et les comptes des tables `radar_*` recomptés contre le relevé initial (§ fin).
  Le jeu de test a ses artefacts, **non comptés** : textes source en faux latin, même téléphone
  partout (d'où « ressemble à 10 biens »), quartiers jamais rattachés, motif d'échec inventé
  (« unreadable » affiché brut), et une réponse « reçue par l'API » posée sur un message parti « à la
  main », combinaison que `RadarWhatsappInbox` n'écrit jamais (le constat P1 du § 3 tient au code,
  pas à cette combinaison).
- **Non relevés au navigateur, décrits à la lecture du code** : la saisie rapide en action (elle lit
  l'URL et appelle l'IA), « J'ai envoyé » et l'envoi par l'API WhatsApp (envoi synchrone, ADR-0081 ;
  aucun pilote configuré ici), le dépôt d'une réponse, l'issue, « Publier » (crée un compte et des
  biens), l'allumage d'un site ou de la demande (lit des sites réels, appelle l'IA), les révisions
  de l'IA (aucune en base), l'onglet « Marché » de l'observatoire avec données (il se calcule sur
  les instantanés de la collecte, aucun en base). **Seul le panneau « Saisie rapide » a été ouvert au
  navigateur** (jamais envoyé) ; les dialogues Doublon, Écarter, Issue du message, Nouvelle cible et
  la confirmation de publication sont décrits **à la lecture du code et des libellés**. L'option
  « pleine page » de l'outil n'a pas étendu la capture (la zone qui défile est `<main>`) : **le bas
  des fiches d'annonce, d'annonceur et de publication est décrit au code**, pas vu.
- **Machine partagée** (`load average` de 9 à 100 pendant l'audit) : ~30 s par capture. Aucune
  lenteur n'est comptée.
- **Outils de `next dev`** (rond « N », « Compiling… ») et bouton flottant « Messagerie » (constat de
  la famille 08) : visibles sur les captures, non comptés.

## Pages

1. [Annonces : `/radar`](#1-annonces--radar) (liste de travail, compteurs, saisie rapide)
2. [Fiche d'une annonce : `/radar/[id]`](#2-fiche-dune-annonce--radarid)
3. [Annonceurs : `/radar/advertisers`](#3-annonceurs--radaradvertisers)
4. [Fiche d'un annonceur : `/radar/advertisers/[id]`](#4-fiche-dun-annonceur--radaradvertisersid)
5. [Publier pour l'annonceur : `/radar/advertisers/[id]/publish`](#5-publier-pour-lannonceur--radaradvertisersidpublish)
6. [Cibles : `/radar/targets`, `/radar/targets/[id]`, `/radar/targets/revisions`](#6-cibles--radartargets-radartargetsid-radartargetsrevisions)
7. [Collecte : `/radar/collecte`](#7-collecte--radarcollecte)
8. [Observatoire : `/radar/observatory`](#8-observatoire--radarobservatory)

Puis : [Transversal](#transversal), [Navigation de la famille](#navigation-de-la-famille--bureau-et-téléphone),
[Synthèse](#synthèse) et [Décisions qui reviennent au porteur](#décisions-qui-reviennent-au-porteur).

---

## 1. Annonces — `/radar`

Code : `app/(super-admin)/super-admin/radar/page.tsx` (17 lignes) ; `components/admin/super/radar/`
`RadarConsole.tsx` (52), `RadarNav.tsx` (85), `BandeauDuRadar.tsx` (121), `RadarWorkList.tsx` (290),
`RadarIntakeSheet.tsx` (286), `codes-radar.ts` (343 : les motifs). TCK-2386, TCK-2461. API :
`admin-radar.php:30-62` (`dashboard`, `listings`).

**Rôle business.** La porte d'entrée de la prospection : ce qui entre (saisi à la main ou trouvé par
la collecte), ce qui attend la relecture, ce qui a échoué, et le coût de l'IA du jour. Chaque
annonce relue vite, c'est un annonceur contacté tant que son annonce est fraîche.

**Fonctions existantes : à garder**

- `<title>` « Radar » ; **navigation du Radar** au-dessus du titre (`RadarNav`, 5 onglets : Annonces,
  Annonceurs avec la **pastille des relances dues** « 1 », Cibles, Collecte, Observatoire), courante
  sur la page et ses fiches.
- H1 « Radar », sous-titre « Les annonces repérées ailleurs : à relire, à contacter, puis à publier
  avec l'accord de l'annonceur. », bouton **« Saisir des annonces »**.
- *Bandeau des compteurs* (`BandeauDuRadar`) : le parcours **À relire → À contacter → Publiées**,
  chaque étape est un bouton qui **filtre la liste** (`aria-pressed`), en couleur d'action quand
  elle attend l'opérateur ; **Échouées** (triangle rouge s'il y en a) et **En attente** (extraction
  en attente) ; **Coût IA du jour** (« $0.00 · ≈ 0 F CFA, sur un plafond de $3.33 », rouge au
  plafond) (`super/radar-super-bureau.png`).
- *Filtre* « Toutes les étapes » (12 étapes), compte de résultats, « Réinitialiser ».
- *Table* (« Annonces du Radar, la plus récente en tête », 25 par page) : **Titre extrait** (→ fiche ;
  « Sans titre extrait » sinon), quartier lu et « · à rattacher » s'il n'est pas rattaché au
  référentiel ; **Étape** (pastille de ton) ; **Prix** (« 450 000 F CFA / mois ») ; **Motif** (« Extraction
  en cours… », « En attente : le plafond de dépense IA du jour est atteint », 40 motifs traduits, et
  « Essayez le texte ou les captures. » quand l'URL n'a pas pu être lue) ; **Site** (et lien externe
  vers la source), type de saisie (URL, Texte, Captures) ; **Saisie le**.
- *Relecture automatique* toutes les quelques secondes tant qu'une extraction tourne, arrêt seul
  ensuite (`RadarWorkList.tsx:87-104`).
- *États* : vide « Aucune annonce pour l'instant · Collez une URL, un texte ou des captures
  d'annonce : l'extraction se lance seule. » ; vide filtré « Aucune annonce à cette étape » ; erreur
  des compteurs avec « Réessayer ».
- *Saisie rapide* (panneau à droite, `RadarIntakeSheet`) : « Collez, enregistrez, recommencez : le
  formulaire se vide et reste ouvert. » ; trois onglets **URL** (une par ligne, 20 au plus, site
  déduit), **Texte** (« numéro de téléphone compris », site d'origine), **Captures** (10 images,
  8 Mo chacune, 24 Mo au total) ; « Dernier envoi » : « Annonce n° 12 créée », « … déjà saisie »,
  « … déjà saisie : extraction relancée » (`saisie/` : panneau ouvert, non envoyé).
- `viewer` : titre, sous-titre et « Le Radar est réservé aux opérateurs support et super-admin. »,
  **sans aucun appel** (`RadarConsole.tsx:26`) (`vide-viewer/radar-viewer-bureau.png`).

**Ce qui marche**

- **Les compteurs sont des filtres**, dans l'ordre du travail (TCK-2461) : on clique « À relire 4 » et
  la liste ne montre plus que cela.
- **La saisie rapide est pensée pour la cadence** : coller, enregistrer, recommencer, sans quitter
  la liste ; un doublon de saisie est reconnu et dit.
- **Les motifs sont en français et disent quoi faire** (« Essayez le texte ou les captures »).

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | liste, `support` | **La liste s'ouvre sur « Toutes les étapes », triée par date de saisie**, pas sur le travail : les 4 annonces « À relire » sont mêlées aux relues, contactées, doublons et échouées (`super/radar-super-bureau.png`, 11 lignes). Le parcours du matin (relire la plus ancienne d'abord) demande un clic sur le compteur à chaque arrivée, et la relecture ouvre « la plus ancienne » (`useGestesFiche.ts:125`) quand la liste montre la plus récente en tête. |
| P2 | liste | **Le filtre ne survit pas au retour.** Étape et page vivent dans l'état du composant (`RadarWorkList.tsx:83-84`), pas dans l'adresse ; « Retour au Radar » depuis une fiche ramène à « Toutes les étapes », page 1. Aucune adresse ne se partage (« regarde les échouées »). |
| P2 | liste | **On ne voit ni l'annonceur ni la recherche.** Aucune colonne « Annonceur » (nom, numéro, nombre de ses annonces), aucune recherche (titre, quartier, numéro), aucun filtre par site ou par cible : retrouver « l'annonce du duplex d'Ouakam » demande de parcourir les pages. |
| P2 | compteurs | **Le parcours saute son milieu.** Le bandeau dit À relire → À contacter → Publiées, et omet **Contactées** et **Accord reçu** (2 annonces ici) : on ne voit pas ce qui attend une réponse ou une publication. « **En attente** » désigne ici une extraction en attente, et dans Annonceurs un message en attente de réponse : un même mot, deux sens, dans la même famille. |
| P3 | compteurs | **Coût de l'IA en dollars** (« $0.00 », « plafond de $3.33 ») devant un chargé de support, avec l'équivalent en F CFA en second. Le coût global (`global_spent_today_usd`) est lu mais pas montré. |
| P3 | en-tête | La navigation du Radar est **au-dessus** du H1 : sous la coque c, elle passe dans la colonne (décision 8a), le H1 reprend sa place. |

**Proposition — bureau** *(dans la coque c : rail « Radar », colonne Annonces · Annonceurs · Collecte
· Observatoire, cf. § Navigation)*

```
┌ Annonces ────────────────────────────────────────────── [+ Saisir des annonces] ┐
│ À relire 4 › À contacter 2 › Contactées 2 › Accord reçu 1 › Publiées 0  │ Échouées 1 │
│ [À relire ▾] [Site ▾] [Cible ▾]  🔍 titre, quartier, numéro      11 résultats     │
├──────────────────────────────────────────────────────────────────────────────────┤
│ Titre extrait               Annonceur           Prix          Site       Saisie   │ 40 px
│ Appartement 3 ch. · Mermoz  Awa Ndiaye (2)      450 000 /mois Expat-Dakar il y a 3 h│
└──────────────────────────────────────────────────────────────────────────────────┘
  Coût de l'IA aujourd'hui : 0 F CFA sur 2 000 F CFA (pied de page, pas un compteur)
```

- Ouverture sur **« À relire », la plus ancienne en tête** (le même ordre que « suivante ») ; l'étape,
  la page et la recherche dans l'adresse.
- Le parcours complet en compteurs (5 étapes + Échouées) ; « En attente d'extraction » nommé.
- Colonnes **Annonceur** (nom et nombre d'annonces, → sa fiche), recherche, filtres Site et Cible.
- Coût de l'IA en F CFA, en pied de liste ; le dollar en infobulle.

**Proposition — téléphone** *(lisible ; c'est l'onglet « Radar » du `support`, décision 9a)* : les
compteurs en une rangée défilante, la liste en cartes (titre, prix, étape), « Saisir des annonces »
en bouton plein bas d'écran : coller une URL depuis le téléphone est le seul geste de saisie utile en
déplacement (voir décision 5).

**Approches de maquette** *(bureau 1440 ; téléphone 390 pour A)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — File de relecture d'abord** *(recommandée)* | Ouverture sur « À relire », parcours complet en compteurs, colonne Annonceur, recherche, filtres Site et Cible ; saisie rapide inchangée | Le matin du support commence au bon endroit ; tout retrouvable | Une colonne de plus à 1280 |
| **B — Liste et fiche côte à côte** | La liste à gauche (360 px), la fiche à droite ; Valider passe à la suivante sans changer de page | Relire 30 annonces sans aller-retour | Fiche à deux colonnes (source et champs) écrasée à 1080 px ; refonte de la fiche |
| **C — Tableau Kanban par étape** | Une colonne par étape, cartes glissables | Le parcours se voit | Les gestes ne se glissent pas (valider demande les champs) ; illisible à 200 annonces |

---

## 2. Fiche d'une annonce — `/radar/[id]`

Code : `app/(super-admin)/super-admin/radar/[id]/page.tsx` (26) ; `components/admin/super/radar/fiche/` :
`RadarListingFiche.tsx` (206), `PanneauSource.tsx` (147), `FormulaireFiche.tsx` (248),
`ChampFiche.tsx`, `ChampQuartier.tsx`, `PanneauNature.tsx`, `RadarDroppedPhones.tsx` (155),
`RadarMatchesPanel.tsx` (225), `PanneauProvenances.tsx` (103), `BarreDesGestes.tsx` (69),
`DialoguesFiche.tsx` (225), `useGestesFiche.ts` (150), `useRaccourcisFiche.ts`. TCK-2387.

**Rôle business.** Le contrôle qualité avant de démarcher : ce qui sera dit à l'annonceur (« votre
appartement de 3 chambres à Mermoz ») et, plus tard, publié sous son nom, se décide ici. Un prix lu
de travers ou un quartier mal rattaché, c'est un message faux et un bien mal placé.

**Fonctions existantes : à garder**

- « ← Retour au Radar » ; H1 = titre extrait (sinon « Annonce n° 12 ») ; pastille d'étape.
- **Deux colonnes** (`lg:grid-cols-2`) : à gauche **la source**, collante au défilement
  (`RadarListingFiche.tsx:86`) : « Voir l'annonce d'origine », texte de l'annonce, photos, captures
  (liens signés qui expirent, « rechargez la fiche pour les renouveler »), « Passage cité » ; à
  droite :
  - **Provenances** (même bien vu sur plusieurs sites : Fiche / Doublon / Fusion automatique,
    « Trouvée par la collecte », « Vue du … au … », dernier prix, « Séparer » une fusion
    automatique) (`super/radar_11-super-bureau.png`) ;
  - **Rapprochements** : alerte « Cette annonce ressemble à N biens ou annonces déjà connus :
    vérifiez avant de valider », une carte par bien ou annonce (vignette, titre, « Ressemblance
    moyenne », signaux « même téléphone », prix, « Ouvrir la fiche Radar » / « Voir la fiche
    publique » / « Chercher dans la console », **« Doublon de celui-ci »**), « Voir les N autres »,
    progression des empreintes de photos ;
  - **Le bien** (titre, description, type, contrat, prix et « Lu : 450 000 FCFA par mois »,
    période, chambres, salles de bain, surface, meublé, équipements), **Le lieu** (ville, quartier
    lu et **rattachement au référentiel** : propositions, ville puis quartier), **L'annonceur**
    (nature présumée, indices, nom lu) ; chaque champ dit sa **confiance** (« À vérifier »,
    « Confiance faible », « corrigé », « L'IA proposait : … ») et le passage cité ;
  - **Numéros de téléphone** : retenus, et « Lus par l'IA, absents de la source » avec
    l'avertissement (« un tel numéro peut appartenir à quelqu'un d'autre ») ; « En faire
    l'annonceur » (confirmation), « Ouvrir la fiche de l'annonceur ».
- **Barre collante** en pied de la colonne droite : « Enregistrer » (« 2 corrections non
  enregistrées », « Annuler les corrections ») et les **trois gestes** **Valider** (`⌘/Ctrl + Entrée`),
  **Doublon** (`D`), **Écarter** (`E`) ; dialogues « Marquer comme doublon » (parmi les
  rapprochements, ou « Annonce du Radar / Bien du catalogue » + identifiant) et « Écarter l'annonce »
  (5 motifs). **Après un geste, la fiche suivante à relire s'ouvre** (`useGestesFiche.ts:125-126`).
- Messages d'erreur précis (« La fiche est incomplète : type, contrat, prix et quartier du référentiel
  sont requis », « De nouveaux rapprochements sont apparus : vérifiez-les, puis validez de
  nouveau ») ; fiche close : « Cette fiche n'est plus à corriger (étape : …) », champs grisés.

**Ce que voit chaque niveau** : `support` et `super_admin` voient la même fiche et les mêmes gestes
(tous `operate`) ; `viewer` : « ← Retour au Radar », « Annonce n° 1 », refus propre, aucun appel.

**Ce qui marche**

- **La source à côté des champs, collante**, avec le passage cité sous chaque champ : on vérifie sans
  chercher.
- **La relecture à la chaîne** : raccourcis clavier affichés et suivante ouverte d'office.
- **La prudence sur les numéros** (absents de la source = avertissement et confirmation) : c'est
  la protection juridique de l'ADR-0077 rendue lisible.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | colonne droite | **Les rapprochements passent avant les champs à relire.** L'alerte et les cartes de rapprochement (≈ 170 px chacune) poussent « Le bien » sous le pli (`super/radar_1-super-bureau.png` : le titre apparaît à y = 680). Le geste principal (relire les champs) demande de faire défiler à chaque fiche ; le rapprochement, utile, se lit mieux résumé (« 2 ressemblances fortes ») et dépliable. |
| P2 | fiche close | **Une fiche close garde tout l'appareil de la relecture.** Sur un doublon : alerte « vérifiez avant de valider », boutons « Doublon de celui-ci », trois gestes grisés, « Aucun geste n'est permis à cette étape » (`super/radar_11-super-bureau.png`). La barre de gestes passe même sur deux lignes à 1440 (Valider seul, Doublon et Écarter dessous). |
| P2 | extraction échouée | **Aucun geste pour relancer.** La fiche dit « plus à corriger » ; le remède (« Essayez le texte ou les captures ») oblige à revenir à la liste, rouvrir la saisie et recoller la source. Un « Relancer avec le texte » ou « Déposer des captures » sur la fiche manque (`super/radar_5-super-bureau.png`). |
| P3 | doublon | Le doublon « manuel » demande un **identifiant** (« Ex. : 1042 ») d'annonce ou de bien : un opérateur ne connaît pas les numéros ; une recherche par titre ou numéro de téléphone le remplacerait. |
| P3 | rapprochements | « Ressemblance **M**oyenne » : capitale au milieu d'une pastille. |

**Proposition — bureau**

- **Ordre de la colonne droite** : Le bien → Le lieu → L'annonceur et ses numéros → Rapprochements
  (résumés en une ligne d'alerte en tête : « ⚠ 2 ressemblances fortes · Voir »), Provenances.
- **Fiche close** : un bandeau d'état (« Doublon de l'annonce n° 6 · Expat-Dakar · Ouvrir »), les
  champs en lecture, **pas** de barre de gestes.
- **Échouée** : bandeau « L'extraction a échoué : … » avec « Relancer », « Coller le texte »,
  « Déposer des captures ».
- Barre de gestes sur une ligne : Enregistrer à gauche, les trois gestes à droite.

**Approches de maquette** *(bureau 1440 ; téléphone lisible)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Les champs d'abord, rapprochements résumés** *(recommandée)* | Source collante à gauche ; à droite champs → lieu → annonceur → rapprochements dépliables ; barre d'une ligne ; états close et échouée | Le geste principal au premier écran | Un rapprochement fort risque d'être lu après la relecture : l'alerte en tête le compense |
| **B — Trois colonnes (source · champs · rapprochements)** | Rapprochements dans une colonne étroite à droite | Tout au premier écran à 1440 | Ne tient pas à 1280 ; trois zones à lire |

---

## 3. Annonceurs — `/radar/advertisers`

Code : `annonceur/RadarAdvertiserList.tsx` (213). TCK-2388, TCK-2413. API : `admin-radar.php:49-50`,
`RadarAdvertiserController::index` (files `to_contact`, `awaiting`, `follow_up`, `left_to_operator`),
`Services/Radar/RadarFollowUps.php`.

**Rôle business.** **La file du démarchage**, le cœur du métier du `support` : qui contacter, qui
attend une réponse, qui relancer, ce que la publication automatique n'a pas pu mettre en ligne. Un
annonceur relancé à l'heure, ou lu le jour où il répond, c'est un accord ; un annonceur oublié, c'est
une annonce qui part ailleurs.

**Fonctions existantes : à garder**

- H1 « Annonceurs », sous-titre « Les files du démarchage : qui contacter, qui attend une réponse,
  qui relancer. »
- **Quatre files en onglets** : À contacter, En attente, À relancer, À reprendre ; **recherche**
  « Nom ou numéro ».
- *Table* (« Les annonceurs de la file ») : **Annonceur** (nom → fiche ; « Ne pas contacter » en
  rouge), **Numéro**, **Nature** (Propriétaire probable, Intermédiaire probable, Agence, Inconnue),
  **Annonces** (À contacter : 2 · Contactées : 0 · Accord : 0), **Échéance de relance** (et « Proposer
  « sans réponse » »), **Prise en charge** (« Pris en charge par vous / par Pape Ndiaye »), et dans
  « À reprendre » **Échéance de purge** (« Première annonce laissée, si personne ne la publie »).
- *Vides* par file, chacun disant ce qui y entre (« Les annonceurs dont une annonce est relue et pas
  encore démarchée apparaissent ici. ») ; vide de recherche.
- Pastille « 1 » des relances dues sur l'onglet « Annonceurs » de la navigation.

**Ce qui marche**

- **Des files nommées par le geste attendu**, et un vide qui explique chaque file.
- **La prise en charge se voit dans la liste** : deux opérateurs ne démarchent pas le même annonceur.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| **P1** | files, `support` | **Une réponse reçue ne fait apparaître l'annonceur dans aucune file.** Moussa Diop a répondu par WhatsApp « Oui c'est d'accord vous pouvez publier » (réponse à trancher, verdict de l'IA « Accord, confiance élevée ») : il reste dans « **En attente** », échéance de relance **6 déc.**, sans aucune marque (`tab-En_attente/`). Le code le confirme : les files ne lisent que `sent_at`, `outcome` et l'échéance (`RadarFollowUps.php:35-55`) ; une réponse reçue par l'API (`RadarWhatsappInbox`, « Rien n'est confirmé ici ») ne change pas la file, et le tableau de bord ne la compte pas (`RadarDashboardController.php:41-55`). La fiche, elle, le dit en ambre (« L'annonceur a répondu… sa réponse n'est pas tranchée »), mais il faut l'ouvrir. La réception n'écrit qu'une ligne au journal d'audit (`radar_consent_reply_received`, `RadarWhatsappInbox.php:142-146`) : **aucune notification, aucun compte, aucune alerte** (l'événement n'est pas au catalogue des alertes). **L'annonceur qui dit oui est vu au mieux à l'échéance de relance**, et d'ici là rien ne part vers lui (ADR-0081). Le défaut mord sur le canal **API** (réponses reçues d'elles-mêmes) ; sur le canal « à la main », c'est l'opérateur qui dépose la réponse, il sait donc qu'elle existe. Aucun pilote API n'est configuré ici : la réponse a été semée (voir les limites). |
| P2 | files | **Un accord confirmé ne se suit dans aucune file.** Après l'issue « Accord », deux voies : l'annonceur **réclame lui-même** ses annonces par le lien du message (`accord.v2`, valable 30 jours, `ClaimLinks`, `config/radar.php:145`), ce qui publie d'office ; ou le super-admin « Publie pour lui ». Ibrahima Fall (accord confirmé) n'apparaît dans aucun onglet (`tab-*`) : ni la file ni la fiche ne disent qu'on **attend sa réclamation**, jusqu'à quand le lien vaut, ni qu'au-delà il faudra relancer ou publier pour lui ; seule la recherche le retrouve. Seuls les échecs de la publication automatique ont une file (« À reprendre »). |
| P2 | onglets | **Les onglets ne disent pas leur compte** : on clique quatre fois pour savoir où est le travail (`vide-support/radar_advertisers-support-bureau.png`) ; seule la pastille des relances dues existe, sur la navigation. |
| P2 | liste | **La file ne survit pas au retour** : `useState('to_contact')` (`RadarAdvertiserList.tsx:174`) ; « ← Retour aux annonceurs » depuis la fiche de Fatou Sarr (« À relancer ») ramène à « À contacter ». Traiter une file à la chaîne demande de recliquer l'onglet à chaque annonceur, et la fiche n'a pas de « suivant ». |
| P3 | table | Le nom n'a pas l'air d'un lien (texte simple, `super/radar_advertisers-super-bureau.png`) ; colonnes « Échéance de relance » et « Prise en charge » vides dans « À contacter » ; numéro non formaté (« +221775989475 » plutôt que « +221 77 598 94 75 »). |

**Proposition — bureau**

```
┌ Annonceurs ─────────────────────────────────────────── 🔍 nom ou numéro ┐
│ Réponses à lire ② · À contacter 1 · À relancer 1 · Accord reçu 1 · À reprendre 0 · En attente 1 │
├──────────────────────────────────────────────────────────────────────────┤
│ Moussa Diop · Intermédiaire probable   « Oui c'est d'accord… »  Accord (IA) │
│   +221 77 265 90 72 · 1 annonce · reçue il y a 2 h        [Lire et trancher ›] │
└──────────────────────────────────────────────────────────────────────────┘
```

- **Deux files de plus, en tête** : **« Réponses à lire »** (une réponse reçue ou déposée, non
  tranchée : extrait, verdict de l'IA, âge) et **« Accord reçu »** (accord confirmé, rien de publié :
  réclamation attendue, échéance du lien, « Relancer la réclamation » ; au super-admin « Publier pour
  lui ›»). « En attente »
  passe en dernier : c'est la seule file où il n'y a rien à faire.
- **Compte sur chaque onglet** ; file, recherche et page dans l'adresse.
- Une **colonne par file** (pas les mêmes colonnes vides partout) : « Réponses à lire » → extrait et
  verdict ; « À relancer » → échéance et rang de relance ; « À reprendre » → motif et échéance de
  purge.
- Sur la fiche, **« Annonceur suivant de la file ›»** une fois l'issue posée.

**Approches de maquette** *(bureau 1440 ; téléphone 390 pour A)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Six files comptées, « Réponses à lire » en tête** *(recommandée)* | Onglets comptés, colonnes par file, extrait de la réponse, « Accord reçu » (réclamation attendue) | L'annonceur qui dit oui est vu le jour même ; chaque file a ses colonnes | Deux files neuves : un compte et un filtre à l'API (`replied`, `consented`) |
| **B — Une boîte de réception unique triée par urgence** | Une seule liste : réponses, relances dues, à contacter, accords reçus, mêlées et triées | Le `support` traite de haut en bas sans choisir | Perd la lecture par file ; « à contacter » (des dizaines) noie les réponses |
| **C — Files actuelles + marque « Réponse reçue »** | Les 4 onglets, une pastille ambre « Réponse reçue » sur la ligne, compte sur les onglets | Correctif minimal | La réponse reste dans « En attente » : il faut la chercher |

---

## 4. Fiche d'un annonceur — `/radar/advertisers/[id]`

Code : `annonceur/RadarAdvertiserCard.tsx` (480) et ses panneaux : `BandeauPriseEnCharge`,
`PanneauIdentite`, `ListeAnnonces`, `PreparationMessage`, `ApercuMessage` (249), `CanalMessage`,
`SuiviMessage`, `DeposerReponse`, `ReponseVerdict` (191), `DialogueIssue` (210), `HistoriqueMessages`,
`RelanceActivation` (221), `DelierCompte`, `ConfirmerRemplacement`. TCK-2388, 2394, 2395, 2426.
API : `admin-radar.php:49-62`, `132-139`.

**Rôle business.** Le poste de démarchage : préparer le message d'accord aux clauses fixes, l'envoyer,
lire la réponse, poser l'issue. C'est là que se gagne l'accord, et là que se joue la conformité
(preuve d'accord, STOP, rien n'est envoyé deux fois).

**Fonctions existantes : à garder**

- « ← Retour aux annonceurs » ; H1 = nom (sinon « Annonceur n° 4 ») ; numéro ; « Cet annonceur a
  demandé à ne plus être contacté (le …) ».
- **Prise en charge** (`BandeauPriseEnCharge`) : « Personne ne traite cet annonceur. Prenez-le en
  charge pour préparer un message. » → **« Prendre en charge »** / « Vous traitez cet annonceur,
  jusqu'à 14:32 » → « Rendre » / « Pape Ndiaye traite cet annonceur… Vous ne pouvez rien y
  préparer » ; renouvelée seule à mi-durée tant que l'onglet est visible (`usePriseEnCharge.ts`).
  **Ouvrir la fiche ne prend rien.**
- **Bandeau ambre d'une réponse non tranchée** : « L'annonceur a répondu par WhatsApp, et sa réponse
  n'est pas tranchée. Lisez-la plus bas… d'ici là, rien ne se prépare ni ne part vers lui »
  (`super/radar_advertisers_2-super-bureau.png`).
- *Publier pour lui* (super-admin seul, s'il y a une annonce couverte et pas de STOP) : « Des annonces
  de cet annonceur sont couvertes par un accord valide… » → `/publish` ; *Compte supprimé* : « Délier
  le compte » (super-admin seul, motif facultatif).
- **Identité** (nom lu, numéro, nature présumée, indices relevés) ; **Annonces** à cocher (titre, prix,
  quartier, étape, n° → fiche, et la raison quand on ne peut pas cocher : « Déjà couverte par un accord
  valide », « Pas encore relue », « Un message envoyé attend sa réponse », « S'efface le … ») ; 10 au
  plus par message.
- **Nouveau message** : langue (Français, English), « N annonces choisies », « Préparer le message »
  (20 annonces au plus par message, `RADAR_OUTREACH_MAX_LISTINGS`) ; remplacement d'un brouillon
  (« Remplacer le message en préparation ? … ses retouches sont perdues »).
- **Message en préparation** (`ApercuMessage`, `CanalMessage`, lu au code) : « Annonces couvertes :
  n° … », « Texte figé : les clauses ne se modifient pas », **Salutation** et **Résumé de l'annonce**
  retouchables (« Enregistrez vos retouches : WhatsApp n'ouvre que le texte enregistré »), « L'IA n'a
  pas rédigé la salutation et le résumé : remplissez les deux champs » ; phrase de la demande (« Ce
  message dit à l'annonceur que des personnes recherchent un bien comme le sien », « Recherché :
  … ») ; **deux canaux** : « Ouvrir WhatsApp » (nouvel onglet, texte exact) puis « J'ai envoyé le
  message » (« Confirmer l'envoi · Oui, je l'ai envoyé ») ; ou « Envoyer par l'API WhatsApp »
  (confirmation, « Meta l'a accepté », cas ambigu « le message a pu partir… compté comme envoyé ») ;
  gabarit non approuvé par Meta ou phrase de la demande → « à la main » seulement ; brouillon
  bloqué (« Ce brouillon ne peut plus être envoyé… Préparez un nouveau message »).
- **Messages envoyés, en attente d'une issue** (`SuiviMessage`) : date, canal, langue ; **réponse de
  l'annonceur** (reçue par l'API, ou **captures déposées** à la main : « Déposer la réponse ») ;
  **verdict de l'IA** (Accord / Refus…, confiance, numéro concordant, clauses retrouvées 4 sur 4,
  discordances ; « Vérification en cours… », « La vérification a échoué : … Lisez les captures
  vous-même ») ; relance due (« Relance due depuis le … », « Préparer la relance », « Classer sans
  réponse », « Les relances sont épuisées… »).
- **Dialogue « Issue du message »** (`DialogueIssue`, lu au code) : « Seule cette confirmation rend un
  accord valide » ; cinq issues avec leur conséquence (« Il accepte : … les annonces passent en
  « accord reçu » », « Il refuse : les annonces sont closes », « STOP … définitivement »,
  « Question : le message reste ouvert », « Sans réponse ») ; « Accord n'est possible qu'avec une
  réponse déposée » ; quand le verdict de l'IA ne va pas dans le sens d'un accord, la liste des
  écarts (numéro, identité, clauses, « la réponse lue n'est pas un oui ») et un **motif obligatoire**,
  conservé avec l'accord ; STOP en **double confirmation** (« Oui, c'est définitif »).
- **Messages envoyés** (historique) : statut (Préparé, Envoyé, Clos) et issue (« Accord confirmé »,
  « Question de l'annonceur »…), date, auteur, langue, **canal** (à la main, API, « envoi non
  confirmé »), **remise** (Envoyé, Remis, Lu, Non remis, et 6 motifs de Meta en clair : « Destinataire
  injoignable sur WhatsApp »…), version des clauses, annonces couvertes, « Texte exact », « Réponses
  déposées » (dépliables).
- **Relance d'activation** du compte créé pour l'annonceur (`RelanceActivation`, lu au code) : période,
  par bien **vues, demandes de contact, demandes de visite**, crédits offerts à l'activation ; nombre
  de relances envoyées, « Prochaine relance possible le … » ; langue, « Ouvrir WhatsApp »,
  « Marquer envoyée » (prise en charge exigée).
- Relecture de la fiche toutes les quelques secondes pendant une vérification ou l'attente d'une
  réponse par l'API, 30 s au plus après l'arrivée (`RadarAdvertiserCard.tsx:401-433`).

**Ce que voit chaque niveau** : `support` : tout, sauf « Publier pour lui » et « Délier le compte »
(`RadarAdvertiserCard.tsx:181`, `:280`) (`support/radar_advertisers_4-support-bureau.png`) ;
`super_admin` : tout ; `viewer` : refus propre.

**Ce qui marche**

- **Les règles de conformité sont dans l'écran, pas dans la tête de l'opérateur** : prise en charge
  exclusive, annonces non cochables avec leur raison, bandeau qui bloque tout envoi tant qu'une
  réponse n'est pas tranchée, verdict de l'IA détaillé (numéro, clauses).
- **L'historique est une preuve** : texte exact, version des clauses, auteur, réponses déposées.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | tête | **La fiche ne dit pas où en est l'annonceur.** Ni file (« À relancer depuis le 26 nov. »), ni prochain geste, ni résumé (« 1 annonce contactée, aucune réponse, relance due »). Sur Fatou Sarr, la relance due est sous le pli (`super/radar_advertisers_3-super-bureau.png`) ; sur Ibrahima Fall (accord confirmé), rien ne dit « à publier : en attente d'un super-administrateur » (`support/radar_advertisers_4-support-bureau.png`). |
| P2 | ordre | **L'ordre de la page est celui de la création, pas du travail.** Identité (redit le nom et le numéro du H1) et « Nouveau message » occupent le premier écran même quand **rien ne peut se préparer** (réponse non tranchée, accord déjà confirmé, toutes les annonces couvertes) ; la réponse à lire et l'issue à poser sont dessous. |
| P2 | `support`, accord | **Sur un accord confirmé, la fiche ne dit pas ce qui reste à faire.** Le `support` n'a ni phrase (« Réclamation attendue jusqu'au 20 déc. »), ni geste (relancer la réclamation, signaler au super-admin) ; le super-admin voit « Publier pour lui » sans savoir si l'annonceur est sur le point de réclamer (§ 3). |
| P3 | dépôt de réponse | Le champ de fichiers est le **contrôle natif du navigateur**, en anglais dans la capture (« Choose Files · No file chosen »), à côté de boutons stylés ; « Saisir l'issue » et « Déposer la réponse » de même poids, grisés. |
| P3 | sections vides | « Messages envoyés, en attente d'une issue · Aucun message n'attend d'issue » et « Messages envoyés · Aucun message… » s'affichent sur un annonceur neuf (`super/radar_advertisers_1-super-bureau.png`). |

**Proposition — bureau**

```
┌ ← Annonceurs · À relancer                                   Annonceur 2 sur 5 › ┐
│ Fatou Sarr  · Propriétaire probable · +221 77 011 78 96          [Prendre en charge] │
│ ● Relance due depuis le 26 nov. · 1 annonce contactée · aucune réponse             │  ← état + prochain geste
├───────────────────────────────────────┬──────────────────────────────────────────┤
│ À FAIRE                               │ ANNONCES (1)                              │
│ Message du 23 nov. · sans réponse     │ ☐ Maison 3 ch. · Yoff · 400 000 · Contactée│
│ [Préparer la relance] [Classer sans   │                                           │
│  réponse]                             │ IDENTITÉ (repliée) · HISTORIQUE (2)       │
└───────────────────────────────────────┴──────────────────────────────────────────┘
```

- **Tête d'état** : file, phrase d'état, **prochain geste** en bouton, « Annonceur suivant ».
- **« À faire » en premier** : selon l'état, la réponse à lire et l'issue, la relance, ou la
  préparation ; « Nouveau message » n'apparaît que si une annonce est cochable.
- Identité repliée sous le nom ; historique replié avec son compte.
- Accord confirmé : « Accord confirmé le … · réclamation attendue jusqu'au … » ; au `support`
  « L'annonceur publie lui-même par son lien ; sinon, un super-administrateur peut publier pour lui » ;
  au super-admin « Publier pour lui ›».

**Approches de maquette** *(bureau 1440 ; téléphone 390 pour A, lisible)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Tête d'état et « À faire » d'abord** *(recommandée)* | Quatre états : à contacter (préparation), réponse à lire (verdict + issue), relance due, accord confirmé (support / super-admin) | Le geste au premier écran, quel que soit l'état | Réordonner 14 panneaux ; la tête d'état demande à l'API un « état » calculé |
| **B — Conversation** | Un fil façon messagerie : messages envoyés, réponses reçues, issues, dans l'ordre du temps ; composeur en bas | Naturel (c'est une conversation WhatsApp) ; l'historique devient la page | Les clauses fixes et la sélection d'annonces se prêtent mal à un composeur ; refonte lourde |
| **C — Ordre actuel, gestes collants** | La page telle quelle, une barre collante « Prochain geste » en pied | Correctif léger | Ne règle pas la lecture : la réponse reste sous le pli |

---

## 5. Publier pour l'annonceur — `/radar/advertisers/[id]/publish`

Code : `publication/RadarPublication.tsx` (381), `CartePublication.tsx`, `PhotosReserve.tsx`,
`ConfirmerPublication.tsx`, `RecapitulatifPublication.tsx`, `DejaPubliees.tsx`, `PublierSousMandat.tsx`,
`CompteACreer.tsx`, `codes-publication.ts`. TCK-2389, TCK-2421 ;
[ADR-0077](../../adr/0077-le-radar.md) § 6, [ADR-0079](../../adr/0079-la-publication-sous-mandat-takussan.md).
API : `admin-radar.php:66-74`, `143-149` (`publish`, super-admin seul).

**Rôle business.** Transformer un accord en biens en ligne : un compte créé pour l'annonceur (sans mot
de passe, activé par code SMS), son espace, ses annonces avec photos. C'est la conversion finale du
Radar, et un geste qui **engage le nom d'une personne** : il ne se défait pas d'un clic.

**Fonctions existantes : à garder**

- « ← Retour à la fiche de l'annonceur » ; H1 « Publier pour Ibrahima Fall » ; « Vérifiez ce qui sera
  créé au nom de l'annonceur, puis confirmez. Rien n'est écrit avant la confirmation. »
- Prise en charge exigée (« Prenez-le en charge pour déposer des photos et publier »).
- **Ce qui sera créé** : Compte (« Un compte sans mot de passe, créé pour l'occasion » / « Compte
  existant, repris tel quel »), Nom, Numéro, Espace ; note sur l'activation par SMS
  (`super/radar_advertisers_4_publish-super-bureau.png`).
- **Annonces couvertes par un accord**, à cocher : titre (ou « Titre construit » avec explication),
  prix, n° → fiche ; **blocages en clair par annonce** (« aucune photo à la source : déposez-en à la
  main », « incomplète : le type, le contrat, le prix et un quartier du référentiel sont requis »),
  ressemblances (« Ressemble déjà à : le bien n° … »).
- **Photos de la réserve** (0/20) : « Récupérer les photos de la source », « Déposer des photos »,
  ordre, retrait, progression de la lecture des photos ; plafond par publication.
- « Publier N annonces » (désactivé, « Cochez au moins une annonce à publier ») → confirmation
  (« Publier pour Ibrahima Fall ? · 1 compte, 1 espace, 1 bien publié avec 3 photos · Elle ne se
  défait pas d'un clic ») → **récapitulatif** (compte créé, espace, liens publics) ; **déjà en
  ligne** (et le second message à envoyer) ; **sous mandat Takussan** (drapeau `radar_mandate`,
  éteint) avec sa propre confirmation.
- `support` et `viewer` : « Publier pour un annonceur est réservé aux super-administrateurs. »
  (`support/radar_advertisers_4_publish-support-bureau.png`).

**Ce qui marche**

- **Un aperçu fidèle avant tout geste irréversible**, et des blocages **par annonce, avec leur
  remède**. C'est l'écran le plus soigné de la famille.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | blocages | **Les blocages se découvrent ici, au dernier pas**, pas là où ils se corrigent. « Un quartier du référentiel est requis » se règle sur la fiche de l'annonce (lien « n° 10 » à l'autre bout de la ligne) ; « aucune photo » se règle ici. Rien sur la fiche de l'annonceur ne prévenait « 1 annonce n'est pas publiable en l'état ». Les blocages sont en **rouge d'erreur** alors que ce sont des tâches. |
| P3 | refus | Le `support` qui ouvre l'adresse lit « Publier pour l'annonceur n° 4 » (sans le nom) et un refus rouge ; le lien « Retour » mène à une fiche qu'il peut ouvrir, c'est juste. Pour le `viewer`, le même lien mène à un autre refus. |

**Proposition — bureau** : une **liste de contrôle** par annonce (✓ champs complets · ✓ quartier
rattaché · ⚠ photos 0/1 minimum · [Corriger sur la fiche ›] [Déposer des photos]) en ambre, pas en
rouge ; la même liste, résumée, sur la fiche de l'annonceur (« 1 annonce sur 1 prête à publier »).

**Approches de maquette** *(bureau 1440)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Liste de contrôle par annonce** *(recommandée)* | Aperçu du compte inchangé ; par annonce, des contrôles cochés ou à faire avec leur lien ; confirmation et récapitulatif inchangés | Les remèdes à portée de clic ; ton juste | Petite reprise de `CartePublication` |
| **B — Publication en panneau depuis la fiche de l'annonceur** | La page devient un panneau latéral de la fiche | Pas de changement de page | Un geste irréversible mérite sa page et son adresse |

---

## 6. Cibles — `/radar/targets`, `/radar/targets/[id]`, `/radar/targets/revisions`

Code : `components/admin/super/radar/cibles/` — `RadarCibles.tsx` (250 lignes), `EncartDemande.tsx`
(262), `PanneauCible.tsx` (415, le panneau de création et de réglage), `ChoixDesLieux.tsx`,
`RadarCibleFiche.tsx` (301), `CarteAnnonceTrouvee.tsx`, `RevisionsDemande.tsx` (384).
[ADR-0087](../../adr/0087-le-radar-lit-par-site-decouvre-par-sitemap-et-cible-la-demande.md) §§ 5-6
(TCK-2468 à 2470). API : `routes/api/admin-radar.php:154-189` (lire : `operate` ; créer, régler,
retirer, allumer la demande, défaire : `publish`).

**Rôle business.** Une cible dit **ce que Takussan cherche** (« F3 à louer à Mermoz, moins de
600 000 F CFA ») : une source « ciblée » ne saisit que ce qui peut y répondre, et l'IA en tire
d'autres, chaque nuit, des **recherches restées sans résultat** sur le site public. C'est le lien
entre la demande des locataires et la prospection : bien réglées, les cibles font entrer l'offre qui
manque, et rien d'autre (moins de coût IA, moins d'annonces à relire).

**Fonctions existantes : à garder**

- *Liste* : titre « Cibles », sous-titre (super-admin) « Ce que la collecte cherche. Une source
  « ciblée » ne saisit que les annonces qui peuvent correspondre à une cible active. » ou (support)
  « … Seul le super-administrateur crée, règle ou retire une cible. » ; **« Nouvelle cible »** au
  super-admin seul (`RadarCibles.tsx:60`).
- *Encart « Cibles tirées de la demande »* (`EncartDemande.tsx`) : état Allumée / Éteinte,
  opérateur (« Au nom de … depuis le … » / « Aucun opérateur »), explication (« Chaque nuit, l'IA lit
  les recherches restées sans résultat… 20 au plus… »), état bloquant (« Éteinte : aucun passage ne
  part… », « Allumée, mais son opérateur n'a plus accès au Radar… »), **Dernier passage** (date et
  issue : 8 issues traduites, « La demande était éteinte : rien n'est parti ») et **Dernière
  révision**, lien « Historique des révisions » ; au super-admin : « Allumer » / « Éteindre » /
  « Reprendre en mon nom » / « Rafraîchir maintenant », avec l'avertissement de coût (« chaque
  passage appelle l'IA en votre nom, sur le budget d'IA »).
- *Filtres* : état (Active, En pause, Retirée), origine (Opérateur, Demande), compte de résultats,
  « Réinitialiser ».
- *Table* (« Les cibles du Radar, de la plus récente à la plus ancienne… ») : **Cible** (nom → fiche,
  pastille « Épinglée », origine), **État**, **Trouvées**, **Dernière trouvaille** ; au téléphone,
  une ligne « 3 annonces trouvées · dernière : … » (`mobileMatches`). Pagination.
- *Panneau de création et de réglage* (super-admin, `PanneauCible.tsx`) : nom ; villes et quartiers
  **du référentiel** (« comme dans la recherche publique »), types, transaction, prix (« Loyer
  mensuel, ou prix de vente »), chambres min/max, meublé, sites, fraîcheur (jours) ; **Aperçu** en
  phrase ; avertissement « Cette cible vient de la demande. En modifier les critères l'épinglera » ;
  refus d'une cible en double avec lien vers l'existante (`PanneauCible.tsx:387`).
- *Fiche d'une cible* : « ← Toutes les cibles », surtitre d'origine, nom, état, **résumé des critères
  en une phrase** (« Appartement · location · jusqu'à 600 000 F CFA ») ; au super-admin : Régler,
  Mettre en pause / Reprendre, Épingler / Désépingler, Retirer (confirmation « Garder la cible » /
  « Retirer la cible ») ; chiffres (Annonces trouvées, Dernière trouvaille, Posée le, Recherches à
  l'origine) ; note d'une cible de la demande (« l'IA peut la régler… » / « Épinglée ou en pause,
  elle n'est plus touchée ») ; « Cible retirée : … Ses annonces restent lisibles. » ; **annonces
  trouvées** en cartes (vignette, titre, prix, quartier, étape, site) → fiche de l'annonce,
  paginées (`support/radar_targets_1-support-bureau.png`).
- *Révisions de la demande* : « ← Toutes les cibles », liste de la plus récente à la plus ancienne
  (« Révision n° », date, « 12 demandes lues », Appliquée / Défaite « le … par … », opérations
  Créée / Réglée / Fusion / Retirée avec les noms, « anciennement « … » », « réunit … », motif de
  l'IA, propositions écartées et leur raison en clair) ; **« Défaire »** au super-admin seul, tant
  qu'aucune révision plus récente ne touche les mêmes cibles (409 `revision_superseded` expliqué).
  Vide : « Aucune révision pour l'instant · … La demande s'allume depuis la page des cibles. »

**Ce que voit chaque niveau**

| Niveau | Liste | Fiche | Révisions |
|---|---|---|---|
| `super_admin` | tout, « Nouvelle cible », « Allumer » la demande (`vide-super/radar_targets-super-bureau.png`) | gestes de réglage | « Défaire » |
| `support` | lecture ; l'encart de la demande occupe **le premier écran** (290 px) pour un réglage qu'il ne peut pas toucher (`vide-support/radar_targets-support-bureau.png`) | lecture | lecture, sous-titre adapté |
| `viewer` | « Le Radar est réservé aux opérateurs support et super-admin. » (refus propre, sans appel) | idem | idem |

**Ce qui marche**

- **Le niveau est lu avant de rendre** : aucun bouton d'écriture pour le `support`, et le
  sous-titre le lui dit (« Seul le super-administrateur… »). C'est le modèle que la famille 08
  réclame pour toute la console.
- **Le résumé des critères en une phrase** et l'**aperçu** du panneau : on lit la cible sans ouvrir
  ses réglages.
- **L'IA est tenue en laisse et le dit** : épinglée ou en pause, une cible n'est plus touchée ; chaque
  révision dit ce qui a changé, pourquoi, et se défait.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | liste, `support` | **Le premier écran du `support` est un réglage qu'il ne peut pas toucher.** L'encart de la demande (explication de 4 lignes, état, opérateur, dernier passage) prend 290 px avant la première cible. Pour le super-admin aussi, c'est un réglage rare posé au-dessus de la liste qu'il consulte. |
| P2 | liste et collecte | **Cibles et collecte ne se citent pas.** Une source « Ciblée » sans cible active « n'en saisit aucune neuve » (texte de la collecte) ; la page Collecte ne dit pas combien de cibles sont actives, la page Cibles ne dit pas quels sites sont allumés, et **aucun lien** ne va de l'une à l'autre (`grep href` : aucun vers `/collecte` dans `cibles/`, aucun vers `/targets` dans `collecte/`). Le super-admin règle un seul mécanisme sur deux pages qui s'ignorent. |
| P2 | fiche | **Une cible ne dit pas ce qu'elle coûte ni ce qu'elle rapporte au bout du parcours.** « Annonces trouvées 1 » ; rien sur combien ont été relues, contactées, publiées, ni sur les recherches publiques qu'elle couvre (seulement « Recherches à l'origine », pour une cible de la demande). On ne sait pas quelle cible garder. |
| P3 | fiche | Surtitre « OPÉRATEUR » pour l'origine : dans la console, « opérateur » désigne aussi le niveau et l'auteur d'un passage ; « Posée par l'équipe » / « Tirée de la demande » se lit sans ambiguïté. |
| P3 | révisions | Page sans entrée propre : on n'y vient que par l'encart ou la fiche d'une cible de la demande. C'est juste (c'est un journal de l'encart), à garder sous Cibles. |

**Proposition — bureau**

- **Cibles devient un onglet de « Collecte »** (voir § Navigation, décision 2) : « Sites · Cibles ·
  Révisions de l'IA », sous une même tête qui dit en une ligne l'état du mécanisme (« 1 site allumé
  sur 2 · 2 cibles actives · demande éteinte »).
- L'**encart de la demande** se replie en une ligne d'état (« Cibles tirées de la demande : éteinte
  · dernier passage 2 déc. 03:40 · Historique ») ; son détail et ses gestes s'ouvrent au clic,
  pour le super-admin.
- **Table des cibles enrichie** : Trouvées · Relues · Contactées · Publiées (entonnoir par cible), et
  une colonne « Sites » (ceux qui la lisent).
- Libellé d'origine : « Posée par l'équipe » / « Tirée de la demande ».

**Approches de maquette** *(bureau 1440 ; téléphone lisible)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Collecte à trois onglets (Sites · Cibles · Révisions)** *(recommandée)* | Tête d'état commune ; onglet Cibles : demande repliée, table avec entonnoir par cible ; fiche inchangée sur le fond | Un mécanisme, une page ; le `support` lit d'un coup ce qui est cherché et où | Une entrée de colonne de moins (le porteur a validé 5 espaces : à trancher, décision 2) |
| **B — Cibles garde sa page, encart replié, liens croisés** | La page actuelle, la demande en une ligne, « Lue par : Expat-Dakar (allumé) » sur chaque cible, lien « Sites de collecte » | Le moins de changement ; respecte les 5 espaces de 8a | Deux pages pour un réglage ; le `support` passe toujours par deux écrans |
| **C — Cibles en panneau latéral de la collecte** | La collecte en page, les cibles dans un panneau à droite | Tout sous les yeux | Panneau trop étroit pour la table et l'entonnoir |

---

## 7. Collecte — `/radar/collecte`

Code : `components/admin/super/radar/collecte/RadarCollecte.tsx` (529 lignes : `CarteSource`,
table des passages). [ADR-0080](../../adr/0080-la-collecte-automatique-du-radar.md), amendé par
ADR-0087 § 1 ; TCK-2392, 2438. API : `admin-radar.php:89-103`.

**Rôle business.** La collecte lit d'office les sites d'annonces : c'est ce qui fait passer le Radar
de la saisie à la main (quelques annonces par jour) à l'inventaire d'un site entier. Elle engage
Takussan (le site lu, son fichier `robots`), et le budget d'IA **au nom de l'opérateur qui l'allume**.

**Fonctions existantes : à garder**

- Titre « Collecte automatique » ; sous-titre (super-admin) « La collecte est éteinte par défaut :
  aucun site n'est lu tant que le super-administrateur ne l'allume pas. Allumer un site vous en fait
  l'opérateur : les annonces trouvées sont extraites en votre nom, sur le budget d'IA. » ;
  (`support`) « Seul le super-administrateur allume un site, règle sa fréquence ou lance un
  passage. »
- *Sites* : une carte par site (Expat-Dakar, CoinAfrique) : état Allumé / Éteint, opérateur
  (« Au nom de … » / « Aucun opérateur »), **Portée** Ciblée / Tout (avec l'explication de chacune),
  **Découverte** Listes / Sitemap (« Ce site ne propose pas de sitemap : il se lit par ses
  listes. »), **Fréquence (minutes)** (60 à 10 080), **Pages au plus** (1 à 20), **URL de départ**
  (une par ligne, hôtes permis, 10 au plus, valeur par défaut rappelée), « Enregistrer »,
  « Lancer un passage », « Allumer » / « Éteindre » ; « Allumée sans opérateur : aucun passage ne
  part. Éteignez-la puis rallumez-la pour en devenir l'opérateur. » Au `support` : la même carte en
  lecture (« Tous les 360 min · 5 pages au plus », pages de départ)
  (`vide-super/radar_collecte-super-bureau.png`, `vide-support/radar_collecte-support-bureau.png`).
- *Derniers passages* : table Site · Début · État (En file, En cours, Terminé, Échoué) · Pages ·
  Cartes · Nouvelles · Connues · Hors cible · Instantanés · Arrêt (11 motifs traduits, « fin de liste
  atteinte ») ; vide « Aucun passage pour l'instant. » ; pagination.

**Ce qui marche**

- **Les conséquences sont dites avant le geste** : allumer fait de vous l'opérateur et engage le
  budget d'IA ; la portée et la découverte s'expliquent sous leur choix.
- **Lecture seule propre pour le `support`** : mêmes informations, aucun champ.
- Les **motifs d'arrêt** des passages sont en français et précis.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | page | **La page ne dit pas si la collecte rapporte.** Pas de synthèse « 7 derniers jours : 4 passages, 212 cartes lues, 18 annonces neuves, 3 publiées » ; la table des passages donne des comptes par passage, sans total, sans lien vers les annonces créées par un passage (`discovered_by_run_id` existe sur l'annonce). Le super-admin ne peut pas juger s'il faut allumer, augmenter la fréquence ou changer de portée. |
| P2 | carte d'un site | **« Lancer un passage » est offert sur un site éteint et sans opérateur** (`vide-super/radar_collecte-super-bureau.png`), à côté d'« Allumer », de même poids. Le passage part bien, **au nom de celui qui clique** (`RadarCrawlScheduler::startManually`, sans garde sur l'état du site) et sur le budget d'IA ; le bouton ne le dit pas, quand « Allumer » l'explique. Deux boutons d'action primaires et secondaires côte à côte, plus « Enregistrer » au pied : trois gestes par carte, sans ordre. |
| P2 | carte d'un site | **Portée « Ciblée » sans cible active = rien de neuf**, et la carte ne le signale pas (cf. § 6). Un avertissement « Aucune cible active : ce site n'apportera aucune annonce neuve · Poser une cible » manque. |
| P3 | `support` | Le sous-titre est **remplacé** par « Seul le super-administrateur… » : le `support` perd la phrase qui dit ce qu'est la page (« Les sites lus d'office, et chacun de leurs passages. »). Même motif sur Cibles et Révisions. |
| P3 | table | 10 colonnes de comptes de même poids ; « Cartes », « Instantanés », « Hors cible » sans aide. |

**Proposition — bureau** *(dans l'onglet « Sites » de Collecte, approche A du § 6)* : tête d'état
du mécanisme ; **une ligne par site** (état, opérateur, portée, fréquence, dernier passage et son
issue, **neuves sur 7 jours**) qui s'ouvre sur ses réglages (super-admin) ; « Allumer » seul en
primaire, « Lancer un passage » dans le menu du site, seulement s'il est allumé ; synthèse sur
7 jours au-dessus de la table des passages ; « Nouvelles : 6 › » mène aux annonces du passage.

**Approches de maquette** : celles du § 6 (A recommandée). Sur la page elle-même :

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Sites en lignes dépliables + synthèse 7 jours** *(recommandée)* | Une ligne par site, réglages au dépli ; synthèse ; passages avec liens | Se lit d'un coup même à 5 sites ; le rendement est en tête | Les réglages ne sont plus visibles sans clic |
| **B — Cartes actuelles, gestes ordonnés** | Les cartes, « Allumer » seul en primaire, synthèse dessous | Proche de l'existant | Une carte de 480 px par site : ne tient pas au-delà de 2 sites |

---

## 8. Observatoire — `/radar/observatory`

Code : `components/admin/super/radar/observatoire/` — `RadarObservatoire.tsx` (54 lignes, deux
onglets), `ClassementAnnonceurs.tsx` (220), `MarcheRadar.tsx` (268), `PartParNature.tsx` (126).
[ADR-0083](../../adr/0083-l-observatoire-du-marche.md), TCK-2393. API : `admin-radar.php:110-117`.

**Rôle business.** Dire **où prospecter** et **qui démarcher d'abord** : les annonceurs qui pèsent le
plus (dont des intermédiaires et des agences qui seraient des clients payants), les quartiers où
Takussan manque d'annonces, le prix au mètre carré, le temps de mise sur le marché. C'est aussi la
matière d'un argument commercial (« à Mermoz, un F3 reste 23 jours en ligne »).

**Fonctions existantes : à garder**

- Titre « Observatoire », sous-titre « Qui pèse sur le marché, ce que vaut le mètre carré, combien de
  temps un bien reste en ligne, et où Takussan manque d'annonces. » ; onglets **Annonceurs** et
  **Marché** (seul l'onglet actif interroge l'API).
- *Annonceurs* : recherche (nom ou numéro), filtre de nature présumée, compte ; table classée par
  volume : Rang, Annonceur (→ sa fiche), Nature, Annonces (dont publiées), Quartiers (« et 3
  autres »), Prix affichés (fourchette par contrat), Sites, **Piste commerciale** (et « À proposer :
  passage en agence » pour une agence ou un intermédiaire déjà doté d'un compte,
  `ClassementAnnonceurs.tsx:38-39`) ; vide « Aucun annonceur classé · Les annonceurs apparaissent ici
  dès qu'une de leurs annonces est relevée. » (`vide-support/radar_observatory-support-bureau.png`).
- *Marché* (lu au code ; aucun instantané en base) : filtres « Vues depuis le », type, contrat, site ;
  cinq tableaux : **Quartiers où Takussan manque d'annonces** (En ligne ailleurs, Sur Takussan,
  Manque), **Prix au mètre carré** (Annonces, Médiane, Moitié centrale), **Temps de mise sur le
  marché** (Disparues, En ligne, Durée médiane), **Sources disparues de biens publiés** (Bien, Site
  source, Disparue le, Sur Takussan : Encore en ligne / Hors ligne), **Part par nature dans la
  durée** ; vide de chacun « Les chiffres se remplissent avec la collecte automatique. »

**Ce qui marche**

- **Le classement mène à la fiche de l'annonceur** : de l'analyse au démarchage en un clic.
- « À proposer : passage en agence » relie la prospection au revenu.
- Seul l'onglet regardé interroge l'API.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | Annonceurs | **« À proposer : passage en agence » ne mène nulle part.** C'est un texte (`ClassementAnnonceurs.tsx:154`), sans lien vers le compte de l'annonceur (famille 09, fiche d'utilisateur) ni geste ; pour le `support`, rien ne dit à qui transmettre. Une piste de revenu notée et perdue. |
| P2 | Marché | **« Sources disparues de biens publiés » est une file de travail rangée dans une analyse.** Un bien publié sur Takussan dont l'annonce d'origine a disparu est peut-être loué ou vendu : c'est un bien à vérifier (« Encore en ligne » en ambre), pas un chiffre. Le tableau n'a aucun geste, et l'événement est alertable (`radar_source_listing_gone`, famille 08). |
| P2 | page | **Onglet, filtres et recherche ne sont pas dans l'adresse** (`RadarObservatoire.tsx:26`, `MarcheRadar.tsx:68`, `ClassementAnnonceurs.tsx:55-57`) : on ne partage pas « le prix au m² des F3 à louer à Dakar », on ne revient pas sur l'onglet Marché. |
| P3 | Marché | Cinq tableaux empilés sans sommaire ; la lecture du marché demande de faire défiler un long écran (lu au code). |

**Proposition — bureau**

- **Observatoire reste au Radar** (8a) ; onglets et filtres dans l'adresse.
- « À proposer : passage en agence » devient un lien vers le compte (« Voir le compte de Moussa
  Diop › », famille 09) au super-admin, et une mention « Signalée à l'équipe commerciale » au
  `support` si l'on veut un geste (ambition).
- **« Sources disparues »** quitte le Marché pour devenir une **file** dans Annonces (étape « Source
  disparue », cf. § 1) : « Vérifier le bien » mène à sa fiche, le compte s'ajoute à « À traiter ».
- Un **sommaire** des cinq tableaux en tête de l'onglet Marché, avec un chiffre-clé chacun.

**Approches de maquette** *(bureau 1440 ; téléphone lisible)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Deux onglets gardés, sommaire chiffré, liens d'action** *(recommandée)* | Classement avec « Voir le compte » ; Marché ouvert sur 4 chiffres-clés puis les tableaux ; sources disparues sorties vers Annonces | Fidèle à l'existant ; chaque piste mène à un geste | Une file de plus dans Annonces |
| **B — Un tableau de bord du marché** | Carte de Dakar par quartier (manque, prix au m²), classement à côté | Très parlant pour un argument commercial | Coûteux ; une carte ne se lit pas au `support` qui démarche |

---

## Transversal

- **Le geste avant le lien : le Radar est le bon élève de la console.** Chaque page lit
  `usePlatformAbilities` avant de rendre : le `viewer` voit un refus propre **sans aucun appel**
  (`RadarConsole.tsx:26`, `RadarAdvertiserList.tsx:177`, `RadarObservatoire.tsx:28`…), le `support`
  ne voit aucun bouton d'écriture (Nouvelle cible, Allumer, Défaire, Publier, Délier) et lit une phrase
  qui le lui dit. C'est le modèle à recopier dans les familles 09 à 13 (constat D de la famille 08).
  Le refus reste une `ErrorState` rouge (constat de la coque, non recompté) et la navigation du Radar
  n'est pas montée pour le `viewer` : il n'a aucun lien sortant que la coque.
- **Aucun état dans l'adresse** dans tout le Radar (`grep useSearchParams` : aucun résultat) :
  étape, file d'annonceurs, onglet de l'observatoire, filtres des cibles, pages. C'est le défaut qui
  casse le travail à la chaîne (§ 1, § 3) et le partage entre opérateurs (§ 8). Compté par page.
- **La journée du `support` n'existe nulle part.** Ce qui l'attend est éparpillé : « À relire » (un
  compteur sur Annonces), « relances dues » (une pastille sur la navigation), réponses reçues
  (aucun compte, § 3), annonces laissées par la publication automatique (un onglet). L'accueil
  proposé par la famille 08 prévoit « Relances Radar dues » dans « À traiter » (décision 3a) ; il
  doit y ajouter **« Réponses à lire »** (la plus urgente) et « À relire », et chacune doit mener à sa
  file filtrée. *(P2, compté ici une fois.)*
- **Vocabulaire** : « En attente » a deux sens (§ 1) ; « Opérateur » désigne une origine de cible,
  l'auteur d'une collecte et un niveau ; « Coût IA » en dollars. À fixer au glossaire
  (`docs/glossaire.md`) avant la maquette : *réponse à lire*, *accord confirmé*, *à publier*,
  *extraction en attente*.
- **Téléphone** : la navigation du Radar défile à l'horizontale et cache Collecte et Observatoire
  sans indice (`vide-super/radar-super-tel.png`) ; la liste des annonces commence au deuxième écran,
  sous les compteurs et le coût de l'IA (`tel/radar-support-tel.png`). Tout est lisible, rien ne
  déborde (`debordementX` = 0 partout). Sous la coque c, la navigation passe dans le menu. *(P3.)*
- **Aucune erreur de console** sur les 66 captures.

---

## Navigation de la famille — bureau et téléphone

**Aujourd'hui** : une seule entrée « Radar » dans la colonne (groupe « Opérations ») ; dedans, une
barre de 5 onglets (`RadarNav`) **au-dessus** du H1 des pages de liste, absente des fiches (qui
n'ont qu'un « Retour »). Pastille des relances dues sur « Annonceurs ».

**Décidé (8a)** : famille « Radar » dans le rail, ses 5 espaces dans la colonne. **Est-ce que ce
découpage tient à l'usage ?** En grande partie, avec un ajustement :

| Espace | Qui, à quelle fréquence | Verdict |
|---|---|---|
| **Annonces** | `support`, plusieurs fois par jour | **Tient.** Entrée de la journée ; pastille « À relire » (le compte de la file). |
| **Annonceurs** | `support`, plusieurs fois par jour | **Tient**, et c'est la plus urgente : pastille « Réponses à lire » (ambre) + relances dues. |
| **Cibles** | `super_admin` qui règle, quelques fois par mois ; `support` qui lit rarement | **À fondre dans Collecte** : une cible ne sert qu'à borner la collecte (« une source ciblée ne saisit que… »), les deux se règlent ensemble, par le même niveau, et ne se citent pas aujourd'hui (§ 6). |
| **Collecte** | `super_admin`, chaque semaine ; `support` qui vérifie qu'elle tourne | **Tient**, devient « Collecte » à 3 onglets : Sites · Cibles · Révisions de l'IA. |
| **Observatoire** | `super_admin` (où prospecter), `support` (qui démarcher) | **Tient** (8a l'a gardé au Radar). |

```
RAIL     COLONNE « Radar » (proposé)
◎ Radar  Annonces            ④      ← à relire
         Annonceurs          ②      ← réponses à lire (ambre), relances dues
         Collecte                    (Sites · Cibles · Révisions de l'IA)
         Observatoire
```

Les fiches (`/radar/[id]`, `/advertisers/[id]`, `/publish`, `/targets/[id]`) gardent leur entrée
de colonne allumée (Annonces, Annonceurs, Collecte), et leur « Retour » ramène à la **file d'où l'on
vient** (état dans l'adresse).

**Parcours relevés et leur coût**

| Tâche | Aujourd'hui | Proposé |
|---|---|---|
| `support`, le matin : savoir ce qui l'attend | Annonces (compteur À relire) → Annonceurs → 4 onglets à cliquer pour voir lesquels ont du monde ; les réponses reçues ne se voient pas : 5 gestes, et une file invisible | Accueil « À traiter » ou colonne : « Réponses à lire 2 · À relire 4 · Relances 1 » : 0 geste |
| `support` : lire la réponse d'un annonceur qui a dit oui | Ouvrir chaque annonceur « En attente » jusqu'à trouver le bandeau ambre, ou attendre l'échéance de relance | Annonceurs › « Réponses à lire » → l'annonceur : 2 gestes, le jour même |
| `support` : relire 10 annonces | Compteur « À relire » → 1re fiche → Valider (suivante s'ouvre) ×10 : bien ; mais « Retour » perd le filtre | Inchangé, et la liste s'ouvre déjà sur « À relire » ; retour fidèle |
| `support` : relancer 5 annonceurs | Annonceurs → « À relancer » → fiche → relance → « Retour » (revient sur « À contacter ») → « À relancer » → … : 4 gestes par annonceur | « À relancer » → fiche → relance → « Annonceur suivant » : 2 gestes par annonceur |
| Super-admin : suivre les accords non réclamés | Aucune file ; les retrouver par la recherche (il faut connaître le nom) | Annonceurs › « Accord reçu » (échéance du lien) → « Publier pour lui » : 2 gestes |
| Super-admin : poser une cible pour la collecte | Cibles → Nouvelle cible ; puis Collecte pour vérifier la portée : 2 pages | Collecte › Cibles → Nouvelle cible, l'état des sites au-dessus : 1 page |

**Téléphone** : l'onglet « Radar » du `support` (décision 9a) ouvre **Annonceurs › Réponses à lire**
(lire et trancher une réponse est le seul geste du Radar qui gagne à être fait hors du bureau), avec
« Coller une annonce » en bouton (une URL vue sur le téléphone). Le reste du Radar est lisible, pas
conçu. *Tension à porter au porteur* : le brief ne conçoit le téléphone que pour quatre gestes urgents
(alertes, KYC, modération, santé), et 9a met le Radar dans la barre du `support` ; la décision 5
tranche ce que cet onglet ouvre.

---

## Synthèse

**Chantiers classés**

| # | Chantier | Pages | Sév. max | Effort | Pourquoi d'abord |
|---|---|---|---|---|---|
| A | **Les files des annonceurs** : « Réponses à lire » et « Accord reçu », comptes sur les onglets, colonnes par file, état dans l'adresse, « annonceur suivant » (ticket API : files `replied` et `consented`, comptes) | `/radar/advertisers`, fiche | **P1** | M | Un annonceur qui dit oui attend l'échéance de relance |
| B | **Fiche d'un annonceur par état** : tête d'état et prochain geste, « À faire » d'abord, sections vides retirées, accord confirmé dit au `support` | `/radar/advertisers/[id]` | P2 | M | Le poste de travail du `support` |
| C | **Liste des annonces** : ouverture sur « À relire » (plus ancienne d'abord), parcours complet, colonne Annonceur, recherche, filtres, état dans l'adresse, coût de l'IA en F CFA | `/radar` | P2 | S | Le premier écran de la journée |
| D | **Fiche d'une annonce** : champs avant rapprochements, fiche close et échouée, « Relancer », barre d'une ligne | `/radar/[id]` | P2 | S | Le geste le plus répété |
| E | **Collecte à trois onglets** (Sites · Cibles · Révisions), tête d'état, synthèse 7 jours, « Lancer un passage » ordonné | `/collecte`, `/targets…` | P2 | M | Un mécanisme, une page ; dit si la collecte rapporte |
| F | **Observatoire et publication** : liens d'action (« Voir le compte »), sources disparues en file, liste de contrôle de publication | `/observatory`, `/publish` | P2 | S | Les pistes mènent à un geste |

**Comptes** : 10 pages auditées en 8 fiches. **P0 = 0 · P1 = 1 · P2 = 24 · P3 = 14.**
Détail : annonces 4 P2 · 2 P3 ; fiche d'annonce 3 P2 · 2 P3 ; annonceurs 1 P1 · 3 P2 · 1 P3 ;
fiche d'annonceur 3 P2 · 2 P3 ; publication 1 P2 · 1 P3 ; cibles 3 P2 · 2 P3 ; collecte 3 P2 ·
2 P3 ; observatoire 3 P2 · 1 P3 ; transversal 1 P2 · 1 P3.

**Correctifs qui n'attendent pas de maquette** (sans choix de design) :

- mettre étape, file, onglet, filtres et page dans l'adresse, et faire revenir « Retour » sur la file
  d'où l'on vient (C, A) ;
- compter les réponses non tranchées au tableau de bord et les marquer « Réponse reçue » sur la ligne
  de l'annonceur, en attendant la file (A) ;
- afficher le compte sur les onglets d'annonceurs (A) ;
- ne pas rendre « Nouveau message », ni les sections « Messages envoyés » vides, quand rien ne peut s'y
  faire (B) ;
- garder le sous-titre de la page pour le `support` et ajouter la phrase de lecture seule à côté (E) ;
- n'offrir « Lancer un passage » que sur un site allumé, ou dire « au nom de vous, sur le budget
  d'IA » (E) ;
- « Ressemblance moyenne » en minuscule ; champ de fichiers stylé et traduit (D, B) ;
- « À proposer : passage en agence » → lien vers le compte (F).

## Décisions qui reviennent au porteur

1. **Les réponses reçues des annonceurs.**
   a) Une file **« Réponses à lire »** en tête des annonceurs (extrait, verdict de l'IA, âge), comptée
   dans la colonne et sur l'accueil (« À traiter ») ; ticket API (file `replied`, compte au tableau
   de bord).
   b) Une boîte de réception unique triée par urgence (réponses, relances, à contacter, à publier).
   c) Garder les 4 files et marquer la ligne « Réponse reçue ».
   **Recommandation : a.** L'accord est le but du Radar ; un « oui » doit se voir le jour même. c
   est le correctif d'attente si l'API n'est pas ouverte tout de suite.

2. **Le découpage de la colonne du Radar** (8a : 5 espaces).
   a) **Quatre entrées** : Annonces · Annonceurs · **Collecte** (onglets Sites · Cibles · Révisions
   de l'IA) · Observatoire.
   b) Les cinq espaces de 8a, tels quels, avec liens croisés entre Cibles et Collecte.
   c) Cinq entrées en deux groupes titrés : « Le démarchage » (Annonces, Annonceurs) et « La
   collecte » (Cibles, Collecte, Observatoire).
   **Recommandation : a.** Cibles et collecte sont un seul mécanisme, réglé par le même niveau ; le
   `support` n'y vient que pour lire. Le découpage de 8a tient pour le reste.

3. **Les accords confirmés, pas encore publiés.** (L'annonceur peut réclamer lui-même par le lien
   du message, 30 jours ; le super-admin peut publier pour lui.)
   a) Une file **« Accord reçu »** dans Annonceurs : réclamation attendue et échéance du lien,
   « Relancer la réclamation » pour le `support`, « Publier pour lui » pour le super-admin ; une
   ligne dans l'« À traiter » du super-admin quand le lien approche de son échéance.
   b) Rien de plus : c'est une attente de l'annonceur ; la fiche dit seulement « réclamation attendue
   jusqu'au … ».
   c) Donner au `support` le geste de publier (`platform.radar.publish` : changement d'ADR-0047).
   **Recommandation : a.** L'accord est l'actif le plus cher du Radar ; un lien qui expire sans que
   personne ne le voie le perd. c engage le nom d'une personne par un niveau qui ne décide pas.

4. **L'ouverture de la liste des annonces.**
   a) Sur « À relire », la plus ancienne en tête (l'ordre de « suivante »).
   b) Sur toutes les étapes, la plus récente en tête (aujourd'hui).
   **Recommandation : a.** Le premier écran est le premier geste.

5. **L'onglet « Radar » du téléphone du `support`** (9a ; tension avec le cadrage « téléphone =
   gestes urgents seulement »).
   a) Il ouvre « Annonceurs › Réponses à lire », avec « Coller une annonce ».
   b) Il ouvre la liste des annonces, comme au bureau.
   c) Le Radar quitte la barre du téléphone (remplacé par « Utilisateurs »), lisible par le menu.
   **Recommandation : a.** Lire et trancher une réponse est le seul geste du Radar qui gagne à être
   fait hors du bureau ; b montre au téléphone une file qu'on traite au bureau.

6. **Les sources disparues de biens publiés.**
   a) Une file dans Annonces (« Source disparue · bien encore en ligne »), avec « Vérifier le bien ».
   b) Le tableau reste dans l'observatoire, avec un lien par ligne vers le bien.
   **Recommandation : a.** C'est un bien peut-être loué ou vendu encore affiché : un geste, pas un
   chiffre.

7. **La fiche d'un annonceur.**
   a) Tête d'état et « À faire » d'abord (approche A du § 4).
   b) Une conversation, façon messagerie (approche B).
   **Recommandation : a.** Elle garde la sélection d'annonces et les clauses fixes, que la forme
   conversation sert mal.

## Jeu de test : créé, capturé, supprimé

- **Relevé initial** (avant toute écriture) : 13 tables `radar_*` à 0 ligne, sauf
  `radar_crawl_sources` = 2 et `radar_demand_settings` = 1 ; `users` = 179, `agencies` = 4,
  `activity_log` = 11 612.
- **Créé** par les fabriques de l'API, sans aucun envoi ni appel d'IA (insertion directe ; aucun
  pilote WhatsApp du Radar configuré ; les tâches planifiées du Radar ne partent pas tant qu'aucune
  source n'est allumée) : 11 annonces, 5 annonceurs, 3 messages envoyés, 2 réponses (dont une
  confirmée), 2 cibles et un lien annonce-cible.
- **Supprimé** par identifiants (`f12-purge.php`, jamais de `TRUNCATE`), puis **recompté** : les
  13 tables `radar_*`, `users`, `agencies` et `activity_log` reviennent **exactement** au relevé
  initial ; 0 média rattaché à un modèle du Radar. Seules les séquences d'identifiants ont avancé.

## Retenu (délégué, 2026-12-03)

Le porteur a délégué le choix (« valide tes propres recommandations après mûre réflexion, sois
ambitieux », 2026-12-03). Retenu : **1a · 2a · 3a · 4a · 5a · 6a · 7a**, maquettes des approches
recommandées.

- **2a** affine ADR-0142 § 4 : le Radar a **quatre** entrées (Annonces · Annonceurs · Collecte ·
  Observatoire) ; Cibles et Révisions de l'IA deviennent des onglets de Collecte (les URL restent,
  la colonne les range sous Collecte).
- **3a sans toucher ADR-0047** : le `support` relance la réclamation, seul le `super_admin` publie
  pour l'annonceur — un niveau qui ne décide pas n'engage pas le nom d'une personne.
- **5a** : la seule exception au « téléphone = gestes urgents » de la console, justifiée par l'usage
  (un « oui » d'annonceur se lit et se tranche le jour même).
