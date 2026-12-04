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
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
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

### Fidélité (passe du 2026-12-03)

| écran · appareil | conformes | écarts | absents | % pixels |
|---|---|---|---|---|
| annonceurs a-0 · telephone | 30 | 19 | 4 | 18.12 % |
| annonceurs a-0 · bureau-1440 | 60 | 33 | 15 | 2.89 % |
| annonceurs a-0 · bureau-1280 | 60 | 33 | 15 | 3.08 % |
| annonceurs a-1 · telephone | 13 | 32 | 16 | 18.8 % |
| annonceurs a-1 · bureau-1440 | 64 | 33 | 15 | 2.9 % |
| annonceurs a-1 · bureau-1280 | 64 | 33 | 15 | 3.1 % |
| annonceurs a-2 · telephone | 30 | 9 | 14 | 18.47 % |
| annonceurs a-2 · bureau-1440 | 60 | 24 | 10 | 3.02 % |
| annonceurs a-2 · bureau-1280 | 60 | 24 | 10 | 3.2 % |
| annonceurs a-3 · telephone | 30 | 9 | 14 | 17.1 % |
| annonceurs a-3 · bureau-1440 | 60 | 24 | 11 | 1.24 % |
| annonceurs a-3 · bureau-1280 | 60 | 24 | 11 | 1.32 % |
| annonceurs a-4 · telephone | 13 | 22 | 29 | 16.01 % |
| annonceurs a-4 · bureau-1440 | 64 | 31 | 15 | 1.85 % |
| annonceurs a-4 · bureau-1280 | 64 | 31 | 15 | 1.97 % |
| annonceurs a-5 · telephone | 30 | 9 | 15 | 16.59 % |
| annonceurs a-5 · bureau-1440 | 60 | 29 | 14 | 1.64 % |
| annonceurs a-5 · bureau-1280 | 60 | 29 | 14 | 1.77 % |
| annonceurs a-6 · telephone | 30 | 8 | 17 | 16.3 % |
| annonceurs a-6 · bureau-1440 | 60 | 12 | 10 | 0.85 % |
| annonceurs a-6 · bureau-1280 | 60 | 12 | 10 | 0.91 % |
| annonceurs a-7 · telephone | 30 | 19 | 4 | 18.12 % |
| annonceurs a-7 · bureau-1440 | 60 | 33 | 15 | 2.89 % |
| annonceurs a-7 · bureau-1280 | 60 | 33 | 15 | 3.08 % |

Zones > 0,5 % : console-f12-annonceurs a-1 bureau-1280 : colonne 0.55 %; console-f12-annonceurs a-1 bureau-1440 : colonne 0.55 %; console-f12-annonceurs a-1 telephone : barre d'onglets 8.93 %; console-f12-annonceurs a-4 bureau-1280 : colonne 0.55 %; console-f12-annonceurs a-4 bureau-1440 : colonne 0.55 %; console-f12-annonceurs a-4 telephone : barre d'onglets 8.93 %.

- Corrections : 171 `text-xs` → `text-[0.75rem]` dans 47 fichiers du Radar (la maquette écrit 12 px, rendus 10,8 à la densité ×0,9 ; inchangé au téléphone) ; onglets des files `lg:leading-normal` ; bouton « Coller » du téléphone rayon 8 et padding 16 ; en-têtes de table en 12 px.
- Fiche : `roles_css` remplacé par `roles` (première ligne de la file, bureau) que `comparer.mjs` lit ; le téléphone n'a pas de rôle (cartes).

Écarts acceptés :

- Écarts de brique (signalés, passe des briques à part — non corrigés ici) : `StatusBadge` (bord 1 px, rayon, 21,6 px de haut au lieu de 20, 10,8 px/500 au lieu de 11 px/600) ; `Button` sm (28,8 px de haut au lieu de 32, rayon 9) ; `DataTable` (cellules : padding qui rétrécit les textes, boîtes d'en-tête 40 px) ; `PuceDeFiltre` à la densité ×0,9 ; `PageDeConsole` (`space-y-6`, titre et sous-titre en 417 px au lieu de 848, en-tête du téléphone).
- Écarts de coque : trait des icônes lucide (`globals.css` : 1,75 au téléphone, 1,5 dès md, au lieu de 2) ; libellé « Radar » de la colonne ; barre d'onglets du téléphone du super-admin.
- Voile des dialogues et bord transparent de `Button` : primitives partagées avec `/app` (ADR-0142 § 3) — d'où les écrans de dialogue à 65-89 % de pixels (le voile couvre la page).
- Encre douce (TCK-658) : textes en `rgb(… / 0.8, 0.75, 0.6)` au lieu d'une encre pleine.
- Données : la base de dev n'est pas celle de la maquette (noms, dates, comptes, longueurs de texte) — écarts de largeur et de contenu.
- Résidu de densité : des textes de 13 px restent à 12,6 (`text-sm` ×0,9) et quelques-uns lisent 12 là où la maquette écrit 11 ou 13 ; non repris un par un.
- `DebouncedSearchInput` : icône 18 px au lieu de 15 (brique). `EmptyState` : 16 → 14,4 px (brique). Zone « colonne » 0,55 % sur a-1 et a-4 bureau (persona) et « barre d'onglets » 8,93 % au téléphone : coque.

- AC-F1 coché (rôles lus, 8/8 écrans). AC-F5 coché (tableau ci-dessus). AC-F6 coché : table 940/940 à 1280 ; document 0 à 1024 et 768 (`balayer`) — à 1024 seule la barre des files défile dans son propre conteneur (722/686). AC-F2/F3 non cochés : écarts de brique, de coque et résidu de densité ; absents non tous motivés. AC-F4 non coché : zones de coque > 0,5 %.
- Rapports : `takussan-web/.fidelite/TCK-3061/` (non versionné).

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 61 conformes · 32 écarts · 2,6 % (avant : 60 · 33 · 2,89 %) ; a-0 téléphone 30 conformes · 19 écarts · 15,55 % (avant : 30 · 19 · 18,12 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevé frais au téléphone (390 × 844) et à 1440 (densité ×0,9), données de dev, sans semis (aucun bloc présent d’un seul côté n’était un état reproductible par ajout seul) ; mesures dans `TCK-3061.json`.

| Écran | Appareil | Conformes | Écarts | Absents | % pixels |
|---|---|---|---|---|---|
| annonceurs a-0 | bureau-1440 | 62 | 31 | 12 | 2,61 |
| annonceurs a-0 | telephone | 30 | 19 | 4 | 15,6 |
| annonceurs a-1 | bureau-1440 | 66 | 31 | 12 | 2,63 |
| annonceurs a-1 | telephone | 13 | 32 | 15 | 16,27 |
| annonceurs a-2 | bureau-1440 | 61 | 22 | 9 | 2,86 |
| annonceurs a-2 | telephone | 30 | 9 | 14 | 18,71 |
| annonceurs a-3 | bureau-1440 | 61 | 23 | 9 | 1,21 |
| annonceurs a-3 | telephone | 30 | 9 | 14 | 17,18 |
| annonceurs a-4 | bureau-1440 | 66 | 28 | 13 | 1,66 |
| annonceurs a-4 | telephone | 13 | 22 | 27 | 15,6 |
| annonceurs a-5 | bureau-1440 | 62 | 26 | 12 | 1,53 |
| annonceurs a-5 | telephone | 30 | 9 | 15 | 16,3 |
| annonceurs a-6 | bureau-1440 | 61 | 11 | 9 | 0,92 |
| annonceurs a-6 | telephone | 30 | 8 | 17 | 16,25 |
| annonceurs a-7 | bureau-1440 | 62 | 31 | 12 | 2,61 |
| annonceurs a-7 | telephone | 30 | 19 | 4 | 15,6 |

Zones (relevé frais) : rail 0,17 %, colonne 0,15 %, en-tête du téléphone 0,01 % ; **barre d’onglets du téléphone du super-admin 8,93 %** (a-1, a-4 ; coque, famille 8) — AC-F4 reste non coché.

**Accepted gaps, by category**

1. **Data.**
   - Names, dates, counts and quotes from the dev dataset.
   - Card order is the API order (`replied`: oldest reply first).
2. **Shared component.**
   - Status pills `StatusBadge` are 22/12 instead of 20/11 (ADR-0142).
   - `Button` sm.
   - `DataTable` cells.
   - Phone shell:
     - content padding of 24 px instead of 16 above the queue chips;
     - colour of the search and menu icons;
     - the **super-admin tab bar** (Moderation · KYC · Health) differs from the drawn one (8.93 %, a-1 and a-4). This is the shell's (family 8), flagged rather than fixed.
3. **Opaque ink.** The mock-up's translucent inks.
5. **Tool matching.** At 1440, the boxes of table cells (the `DataTable` padding shrinks the text).

**Defects fixed**: none in this pass. The cards and table already match apart from the gaps above.

**Not explained, so AC-F2/F3 stay unticked.**
- The "Replies to read" card leaves out the listing title and the name of whoever dropped the screenshots ("Reçue par WhatsApp à 11:42 · Duplex 4 chambres · Ouakam", "Captures déposées par Pape Ndiaye …").
- The queue row (`RadarAdvertiserRowReply`, TCK-3060 contract) serves neither, so closing it needs an API field.

**AC-F4 stays unticked.** The super-admin phone tab bar is at 8.93 % (shell). Everywhere else: rail 0.17 %, column 0.15 %, phone header 0.01 %.
