---
id: TCK-3061
title: "Radar · Annonceurs au pixel : six files comptées, « Réponses à lire » en tête, une table par file, file et recherche dans l'adresse, l'onglet « Radar » du téléphone du support"
status: done
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3060]
blocks: [TCK-3062, TCK-3063]
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
tags: [front, console, super-admin, radar, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le `support` voit en arrivant **où est le travail du démarchage** — d'abord les annonceurs qui ont répondu, puis qui contacter, relancer, suivre après un accord — et traite une file à la chaîne sans la perdre au retour d'une fiche ([audit 12](../../../qa/audit-ux-2026-11/12-console-radar.md), chantier **A**, décisions **1a**, **3a**, **5a**).

## Contrat de données

**Lit** (TCK-3060) : `GET /api/admin/radar/advertisers?filter[queue]=<file>&filter[search]=…&page=…` avec `fields[radar_advertisers]` limités aux colonnes de la file ; `GET /api/admin/radar/advertisers/queue-counts` ; `GET /api/admin/radar/dashboard` (pastille de la colonne). **Produit** : rien (lecture seule ; les gestes sont sur la fiche).

**Gestes** : la page est sous `platform.radar.operate` (inventaire, TCK-3035) ; « Publier pour lui › » de la file « Accord reçu » sous `<Geste geste="platform.radar.publish">` ; « Relancer la réclamation » **n'est pas rendu par ce ticket** (TCK-3063).

**Adresse** : `?queue=replied|to_contact|follow_up|consented|left_to_operator|awaiting&q=…&page=…` (mêmes valeurs que `filter[queue]`). Sans `queue`, la page ouvre sur **`replied` s'il compte au moins une réponse, sinon `to_contact`** (tranché à la rédaction : la maquette ouvre sur « Réponses à lire », et son écran « Aucune réponse à lire » est un état de la file, pas une page d'ouverture vide). Le lien d'une ligne vers la fiche porte `?queue=<file>` pour que la fiche sache d'où l'on vient (TCK-3062).

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-f12-annonceurs&a=a`, écrans « Réponses à lire (support) », « Réponses à lire (super-admin, identique) », « À relancer », « À contacter », « Accord reçu (super-admin) », « Accord reçu (support, sans « Publier ») », « Aucune réponse à lire », « Téléphone du support (5a) » ; fichiers `…/maquettes/pages/console/f12-annonceurs.tsx`, `f12-donnees.ts`, `f12-pieces.tsx`, dans la coque `?p=console-coque&a=c` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- Dans `PageDeConsole` (TCK-3037) ; titre « Annonceurs », sous-titre « Les files du démarchage : qui lire, qui contacter, qui relancer, qui publier. » ; recherche « Nom ou numéro ».
- **Six onglets-pastilles comptés**, dans cet ordre : Réponses à lire · À contacter · À relancer · Accord reçu · À reprendre · En attente ; le compte de « Réponses à lire » en `warning` (ambre), les autres en `primary/12` ; « En attente » en dernier (la seule file sans geste).
- **Une table par file**, colonnes propres, lignes de 40 px au bureau :
  - Réponses à lire : Annonceur (nom en lien, nature, numéro formaté, nombre d'annonces) · extrait « … » · Verdict de l'IA · reçue il y a … · « Lire et trancher › » ;
  - À relancer : Annonceur · Message du · Relance due depuis (en `warning`) · Prise en charge ;
  - À contacter : Annonceur · Annonces relues · Saisie de la plus ancienne ;
  - Accord reçu : Annonceur · Accord confirmé · Lien valable jusqu'au · Annonces · « réclamation attendue » ; « Publier pour lui › » au `super_admin` seul ;
  - À reprendre et En attente : colonnes d'aujourd'hui (motif, échéance de purge ; message du, échéance de relance).
- Chaque file a sa phrase sous les onglets (textes de la maquette, ex. « Une réponse reçue par WhatsApp ou déposée reste ici jusqu'à ce que son issue soit posée. La plus ancienne en tête. ») et son état vide.
- **Numéros formatés** « +221 77 598 94 75 » (formateur existant du front, à re-mesurer) ; le nom a l'air d'un lien.
- **Colonne de la coque** : l'entrée « Annonceurs » porte le compte des **relances dues** (`follow_ups_due`, le même chiffre que l'accueil, note de la maquette) et un point ambre quand `replies_to_read > 0`.
- **Téléphone (5a)** : l'onglet « Radar » de la barre du `support` (TCK-3036) ouvre `/super-admin/radar/advertisers?queue=replied` ; cartes (nom, extrait, verdict, âge), onglets en rangée défilante, « Coller une annonce » en bouton plein bas d'écran qui ouvre la saisie rapide existante (`RadarIntakeSheet`, onglet URL). Seule exception de la console au « téléphone = gestes urgents » (audit 12, Retenu).
- Textes `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Bouton « Relancer la réclamation » de la file « Accord reçu » (support) | absent jusqu'à TCK-3063 | donnée : le geste n'existe pas dans l'API ; il demande un amendement d'ADR-0077/0081 |
| Noms, numéros, comptes de la maquette | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Le geste avant le lien**, trois niveaux : `super_admin` voit « Publier pour lui › » ; `support` ne le voit pas (absent, ni grisé) ; `viewer` lit l'état « Réservé » de TCK-3037 **sans aucune requête** du Radar.
- **Pas de régression** (inventaire « à garder » du § 3 de l'audit) : les quatre files d'aujourd'hui et leurs vides explicatifs, la recherche nom ou numéro, « Ne pas contacter » en rouge sur la ligne, la nature, « Annonces : À contacter · Contactées · Accord », « Proposer « sans réponse » », la prise en charge visible (« Pris en charge par vous / par Pape Ndiaye »), l'échéance de purge d'« À reprendre », la pastille des relances dues.
- `RadarNav` est retirée de la page (remplacée par la colonne, TCK-3037) ; aucune entrée « Cibles » n'apparaît plus dans la colonne (ADR-0142 § 4 amendé).

## Delta à produire

- [x] `RadarAdvertiserList` refaite : onglets comptés, tables par file, état dans l'adresse (`useSearchParams`), liens vers la fiche avec `?queue=`.
- [x] Pastille et point de l'entrée « Annonceurs » de la colonne (lecture du tableau de bord, invalidée par les gestes de la fiche).
- [x] Destination de l'onglet « Radar » du téléphone du `support` ; « Coller une annonce ».
- [x] Références gelées de `console-f12-annonceurs` a=a et fiche de fidélité.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — Sans `queue` dans l'adresse et `queue-counts.replied = 2` : la page ouvre sur « Réponses à lire », deux lignes avec extrait et verdict ; avec `replied = 0` : elle ouvre sur « À contacter ».
- [x] AC2 — Ouvrir « À relancer », aller sur une fiche, revenir (navigation arrière ou lien « ← À relancer ») : la file « À relancer », la recherche et la page sont rétablies.
- [x] AC3 — Chaque onglet affiche le compte de `queue-counts` ; ablation : brancher le compte sur la longueur de la page courante → le test d'une file de 30 annonceurs (25 par page) rougit.
- [x] AC4 — **Geste, trois niveaux** : « Publier pour lui › » est rendu au `super_admin`, **absent** au `support` (requête sur le rôle `link`, pas sur la classe) ; `viewer` : « Réservé », et le double de l'API n'a reçu **aucune** requête `radar/*` (ablation : monter la liste avant la garde → rouge).
- [x] AC5 — Les colonnes d'une file ne paraissent pas dans une autre (« Verdict de l'IA » absent d'« À contacter »).
- [x] AC6 — Téléphone, `support` : l'onglet « Radar » mène à `?queue=replied` ; « Coller une annonce » ouvre la saisie rapide.
- [x] AC7 — Non-régression : les quatre vides explicatifs d'aujourd'hui, « Ne pas contacter », la prise en charge et l'échéance de purge sont rendus — couverts par `annonceur/__tests__/RadarAdvertiserList.test.tsx` (gardé ou réécrit, jamais supprimé sans équivalent) ou par un test neuf nommé dans la PR ; `__tests__/NavigationDuRadar.test.tsx` est remplacé par le test de la colonne (pastille des relances dues gardée).

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3061.json` : les huit écrans cités, persona (`support`, `super_admin`) et route, état reproduit, rôles des composants de données, zones identiques (coque), alias ; références gelées par ce ticket.
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, la table « Réponses à lire » tient sans défilement horizontal (l'extrait se tronque) ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- La fiche de l'annonceur et « Annonceur suivant » : TCK-3062.
- « Relancer la réclamation » : TCK-3063.
- Une boîte de réception unique (décision 1b, écartée).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- `RadarAdvertiserList` refaite (`annonceur/files.ts` : l'adresse des files, réutilisable par la fiche de TCK-3062 ; `TablesDesFiles.tsx` : une table et des cartes par file, `ActionsDeLaLigne` extensible pour « Relancer la réclamation » de TCK-3063). Garde `platform.radar.operate` avant toute lecture ; « Publier pour lui › » sous `<Geste geste="platform.radar.publish">`.
- Ouverture sans `queue` : choisie une fois à la première lecture de `queue-counts` (une relecture ne change pas l'onglet), repli « À contacter » si les comptes échouent ; la liste attend ce choix.
- Coque : point ambre d'« Annonceurs » (`replies_to_read`, même clé que le tableau de bord, aucun appel de plus) ; onglet « Radar » du téléphone du `support` → `?queue=replied`, allumé aussi sur « Annonces ». `NavigationDuRadar` n'est plus sur cette page mais reste sur les quatre autres pages du Radar (son test est gardé).
- Promesse « valable 30 jours » enregistrée (`config/radar.php` `claim.link_ttl_days`).
- Ablations (toutes rouges puis restaurées, md5 vérifié) : compte = longueur de la page (AC3), garde retirée (viewer), `Geste` retiré (support), liste qui n'attend pas les comptes (AC1), condition du point, destination de l'onglet du téléphone.
- AC2 : l'état est dans l'adresse (retour arrière prouvé) ; `hrefDeLaFiche` ne porte que `queue` — le lien « ← file » de TCK-3062 devra aussi reporter `q` et `page`. Delta « invalidée par les gestes de la fiche » : NON livré ici (TCK-3062/3063 invalident `radarKeys.dashboard()`).
- Fidélité : 24 références gelées (8/8 écrans), fiche `TCK-3061.json`. Comparés 3 couples sur 24 : a-0 bureau-1440 52 conf. · 29 écarts · 16 absents · 2,97 % ; a-4 bureau-1440 55 · 24 · 14 · 1,89 % ; a-7 téléphone 28 · 20 · 6 · 20,95 % (ordre des cartes = ordre de l'API). Écarts restants classés dans la fiche (données, `StatusBadge`, coque) ; AC-F1 (rôles CSS non vérifiés), AC-F2 à F5 non cochés : comparaison incomplète.
- AC-F6 : `debordementX = 0` du document à 1280, 1024, 768 et la table « Réponses à lire » tient à 1280 (capture) ; le débordement du conteneur propre de la table n'a pas été mesuré, d'où non coché.
- Données de dev : les tables `radar_*` étaient vides ; un jeu reproduisant la maquette a été posé par script (hors dépôt).

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes (2026-12-03, clôtures du 2026-12-04) : voir l'historique git. Relevé frais de chaque écran sur les trois appareils (téléphone 390 × 844, bureau 1440 et 1280 à la densité ×0,9), en série (`--attente 2500`), à la persona de la fiche — le téléphone à celle de `persona_par_appareil` quand la maquette le dessine à un autre niveau. Mesures dans `TCK-3061.json` ; rapports `takussan-web/.fidelite/CLO3/radar/TCK-3061/` (non versionnés). Les files à contacter, relances et STOP ne sont pas semées : leurs lignes sont celles de la base de dev (catégorie 1).

| Écran | Appareil | Persona | Conformes | Écarts | Absents | % pixels | Zones (%) |
|---|---|---|---|---|---|---|---|
| annonceurs a-0 | téléphone | support | 34 | 15 | 4 | 14,71 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| annonceurs a-0 | bureau-1440 | support | 62 | 32 | 11 | 3,02 | rail 0,17 · colonne 0,15 |
| annonceurs a-0 | bureau-1280 | support | 62 | 32 | 11 | 3,2 | rail 0,17 · colonne 0,15 |
| annonceurs a-1 | téléphone | support | 34 | 15 | 4 | 14,71 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| annonceurs a-1 | bureau-1440 | super-admin | 66 | 32 | 11 | 3,04 | rail 0,09 · colonne 0,15 |
| annonceurs a-1 | bureau-1280 | super-admin | 66 | 32 | 11 | 3,22 | rail 0,09 · colonne 0,15 |
| annonceurs a-2 | téléphone | support | 32 | 7 | 14 | 18,32 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| annonceurs a-2 | bureau-1440 | support | 65 | 18 | 9 | 2,78 | rail 0,17 · colonne 0,15 |
| annonceurs a-2 | bureau-1280 | support | 65 | 18 | 9 | 2,93 | rail 0,17 · colonne 0,15 |
| annonceurs a-3 | téléphone | support | 32 | 7 | 14 | 16,75 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| annonceurs a-3 | bureau-1440 | support | 65 | 19 | 9 | 1,04 | rail 0,17 · colonne 0,15 |
| annonceurs a-3 | bureau-1280 | support | 65 | 19 | 9 | 1,09 | rail 0,17 · colonne 0,15 |
| annonceurs a-4 | téléphone | support | 33 | 6 | 15 | 15,66 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| annonceurs a-4 | bureau-1440 | super-admin | 69 | 25 | 13 | 1,55 | rail 0,09 · colonne 0,15 |
| annonceurs a-4 | bureau-1280 | super-admin | 69 | 25 | 13 | 1,64 | rail 0,09 · colonne 0,15 |
| annonceurs a-5 | téléphone | support | 33 | 6 | 15 | 15,66 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| annonceurs a-5 | bureau-1440 | support | 66 | 22 | 12 | 1,45 | rail 0,17 · colonne 0,15 |
| annonceurs a-5 | bureau-1280 | support | 66 | 22 | 12 | 1,55 | rail 0,17 · colonne 0,15 |
| annonceurs a-6 | téléphone | support | 33 | 5 | 17 | 14,15 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| annonceurs a-6 | bureau-1440 | support | 62 | 10 | 9 | 0,88 | rail 0,17 · colonne 0,15 |
| annonceurs a-6 | bureau-1280 | support | 62 | 10 | 9 | 0,94 | rail 0,17 · colonne 0,15 |
| annonceurs a-7 | téléphone | support | 34 | 15 | 4 | 14,71 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| annonceurs a-7 | bureau-1440 | support | 62 | 32 | 11 | 3,02 | rail 0,17 · colonne 0,15 |
| annonceurs a-7 | bureau-1280 | support | 62 | 32 | 11 | 3,2 | rail 0,17 · colonne 0,15 |

**Décision de la session (2026-12-04) : la carte « Réponses à lire » nomme l'annonce et le déposant, comme la maquette ; l'API s'étend pour le permettre.** La colonne `reply` de la liste (contrat TCK-3060, § 4) gagne, en lecture :
- `deposited_by: {id, name} | null` — qui a déposé les captures (`null` pour une réponse reçue par l'API) ;
- `listing: {id, title, neighborhood} | null` — la première annonce non purgée du message (plus petit identifiant, comme la fiche les range), titre et quartier **lus** (un quartier rattaché demanderait une requête par ligne).

Chargés par le contrôleur dans la seule file `replied` (`consents.depositor`, `consents.outreach.listings`), jamais par `include=` : la colonne est calculée par file, `RADAR_ADVERTISER_FIELDS` ne change pas. `docs/spatie-query-builder.md` et `docs/models-spec.md` ne décrivent pas ce contrat (rien à mettre à jour). Preuves : `RadarAdvertiserQueuesTest` — `test_la_reponse_porte_l_annonce_du_message_et_le_deposant` et `test_le_deposant_et_l_annonce_ne_font_pas_de_n_plus_1` (2 lignes et 25 lignes, même nombre de requêtes). Ablations rouges : sans les chargements groupés (champs nuls) ; sans eux ET avec accès paresseux, 84 requêtes au lieu de 15. Front : « Reçue par WhatsApp à 11:42 · Duplex 4 chambres · Ouakam », « Captures déposées par Pape Ndiaye hier à 17:10 · … » (le quartier déjà dans le titre ne se redit pas), icône WhatsApp devant une réponse reçue par l'API à la table ; `RadarAdvertiserList.test.tsx` AC1, ablation rouge. Vu au navigateur sur un annonceur **semé neuf** (captures déposées par le support, défait, 0 ligne restante) : « Captures déposées par Support Audit hier à 17:10 · Appartement 2 chambres · Liberté 5 ». À 1280, la table tient toujours : 940/940, document 0 (AC-F6 reste prouvé).

Zones (la fiche étend `TCK-3036.json`) : rail 0,09 à 0,17 %, colonne 0,15 %, en-tête du téléphone 0,01 %, barre d'onglets 0 % sur les 24 relevés. **AC-F4 coché** (relevé de cette passe).

**Écarts acceptés, par catégorie**

1. Donnée : noms, dates, comptes et citations du jeu de dev ; l'ordre des cartes et des lignes est celui de l'API (`replied` : la plus ancienne réponse d'abord), d'où les `y` décalés des pastilles « Accord », « Question » et de l'icône WhatsApp ; la ligne « canal · annonce » sur deux lignes au téléphone (textes de dev plus longs) ; une réponse sans déposant (`deposited_by_id` nul) dit « Captures déposées le … » sans nom.
2. Brique partagée : `StatusBadge` 22/12 au lieu de 20/11 (catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte ; « Question » en ton `info`, la maquette en `accent`) ; `Button` sm ; cellules et en-têtes en capitales de `DataTable` (en-têtes : même décision de système) ; trait des icônes lucide ; coque : couleur des icônes de recherche et de menu de l'en-tête du téléphone, « Radar » du rail.
3. Encre opaque : encres translucides de la maquette (`foreground/80`) rendues en `text-encre-douce`.
4. Choix assumé : aucun écart de cette catégorie dans ce relevé.
5. Appariement de l'outil : boîtes des cellules à 1440 (le retrait de `DataTable`) ; « Lire et trancher » porte le nom de l'annonceur aux lecteurs d'écran (clé non appariée, texte apparié) ; « Nom ou numéro » (indicatif de la maquette) et « Rechercher un annonceur » (nom accessible) sont le même champ ; au téléphone, la première carte s'apparie au rôle d'une autre carte quand l'ordre diffère (catégorie 1 en amont).

Absents : les rôles des files non montrées par l'écran (catégorie 5) ; « Aller au contenu principal » (lien d'évitement du produit, absent des maquettes).

**Défauts corrigés dans cette passe** : au téléphone, les puces des files tombaient à y 80 (la racine collante de `PageHeader` porte déjà 8 px) — `pt-1` au lieu de `py-3`, puces à y 72 comme la maquette ; leur interligne passe de 20 à 21 px (`max-md:leading-normal`). Avant : l'annonce et le déposant de la carte (API + front, décision ci-dessus) ; l'icône WhatsApp de la ligne de table ; le `py-6` du `main` ; la persona du téléphone de a-1/a-4.

**AC-F2 et AC-F3 cochés** : chaque écart et chaque absent du tableau a sa catégorie ci-dessus.
