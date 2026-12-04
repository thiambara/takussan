---
id: TCK-3039
title: "Alertes de la console : deux onglets « Déclenchées · Règles », dialogue par canal, « Marquer vu » au téléphone, lecture par niveau"
status: done
phase: P1
family: front
estimate: M
wave: 101
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3034, TCK-3036, TCK-3037]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#59-alertrule-"
tags: [front, console, super-admin, alertes, mobile, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

L'opérateur d'astreinte ouvre « Alertes » — au téléphone le soir comme au bureau — et voit ce qui a sonné, sur quoi, qui a été prévenu, si c'est vu ou réglé, et le super-admin règle à côté qui est prévenu de quoi, par quel canal, sans deviner quel champ sert quel canal ([ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) § 7).

## Contrat de données

- `GET /api/admin/alert-triggers` (`filter[state]`, `filter[family]`, `filter[since]`, `include=deliveries,acknowledgedBy`, paginé), `GET /api/admin/alert-triggers/summary`, `POST …/{id}/acknowledge`, `POST …/acknowledge-all` — TCK-3034. La **portée par niveau** est celle de l'API (exploitation pour tous, Radar pour `support` et au-dessus, Argent et Sécurité au `super_admin`) : le front n'en recopie rien, il affiche ce qu'il reçoit.
- `GET /api/admin/alert-rules` (`last_fired_at`, `last_failure`, `catalogue_families`), `POST`, `PATCH` (dont `is_active`), `DELETE`, `POST …/{id}/test` — existants, enrichis par TCK-3034 ; `super_admin` seul.
- `recipients` d'une règle garde sa forme (`{emails: [], webhooks: []}`) : le dialogue par canal range les URL de webhook par hôte à l'envoi (Slack → `hooks.slack.com`, Discord → `discord.com`), règle que `SendAdminAlert::channelForUrl()` applique déjà.

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-alertes&a=a` — écrans « Déclenchées », « Une alerte ouverte », « Règles (une désactivée, deux échecs d'envoi) », « Nouvelle règle (au téléphone : sans édition) », « Test envoyé », « Test refusé », « Rien n'a sonné », « Aucune règle », « Chargement », « Niveau Lecture », « Niveau Support » ; dans la coque `?p=console-coque&a=c` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- Titre « Alertes », sous-titre « Ce qui a sonné, et qui est prévenu. » (« … En lecture seule. » pour `viewer` et `support`), `<title>` « Alertes · Console Takussan » ; « Tout marquer vu » (`super_admin`).
- **Déclenchées** (onglet avec compte « à voir ») : puces « À voir · Toutes » puis familles « Exploitation · Argent · Sécurité des comptes · Radar » (seulement celles que le niveau reçoit), « 30 derniers jours » ; table à lignes de 52 px : Quand · Événement (libellé + famille) · Détail · Prévenus · État (« À voir » en `warning`, « Vu » avec infobulle « Vu par Mariama Diallo à 14:05 », « Réglée à 14:20 ») · lien vers l'objet (« Voir les tâches › », « Voir la santé › », « Voir l'agence › » — seulement si la page est ouverte au niveau) · « Marquer vu » (`super_admin`). Une alerte ouverte en panneau droit (bureau) ou en page (téléphone) avec les envois un par un (canal, destinataire, envoyé / refusé et pourquoi).
- **Règles** (`super_admin`) : Événement (libellé, famille, pastille « Désactivée ») · Canaux · Prévenus (« ops@takussan.sn + 1 ») · **Active** (interrupteur) · Dernière fois (« il y a 3 h » / « jamais ») · Échecs d'envoi (rouge, infobulle tirée de `last_failure` : « 2 envois refusés le 8 nov. : l'adresse du webhook Discord est introuvable. Vérifiez-la, puis réactivez la règle. ») · Tester · Modifier · Supprimer (double confirmation « SUPPRIMER » gardée).
- **Dialogue** « Nouvelle règle » / « Modifier la règle » (560 px) : l'événement dans une liste **groupée par famille** avec sa phrase d'explication ; un **bloc par canal coché** — E-mail → « Adresses e-mail » en jetons validés ; Slack → « Adresse du webhook Slack » ; Discord → « Adresse du webhook Discord » ; « Envoyer un test à ces destinataires » (états « Test envoyé », « Test refusé » avec la raison).
- **Téléphone** : « Déclenchées » seul, en cartes (« ⚠ Rafale d'échecs de tâches · il y a 12 min · 47 échecs sur l'heure · Prévenus : ops, #astreinte · [Voir les tâches] [Marquer vu] ») ; « Règles » lisibles, sans édition.
- Libellés d'événements : la phrase de la rafale suit le code (« 20 échecs ou plus en une heure », `FAILED_JOBS_SPIKE_THRESHOLD`), pas la maquette (« en 10 minutes »). La clé technique n'est plus affichée sous le libellé. `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| « Niveau Lecture » voit l'impersonation, le reversement, l'agence suspendue | il voit l'**exploitation** seule ; `support` + Radar | donnée : l'API ne les rend pas à ce niveau (ADR-0047 § 1, décision de TCK-3034) ; hors des trois exceptions d'ADR-0106 § 2, validé par le porteur sur le rideau |
| Détail de l'impersonation : « motif « ticket de support n° 4821 » » | sans le motif (« Mariama Diallo → Awa Ndiaye ») | donnée : l'API ne rend pas le motif dans le journal (TCK-3034) |
| « 20 échecs en 10 minutes » | « 20 échecs ou plus en une heure » | donnée (le seuil du code) |

## Contraintes strictes (métier)

- **Le geste avant le lien** : l'inventaire (TCK-3035) passe « Alertes » de `'super_admin'` à `platform.health.view` **dans ce ticket** ; l'onglet « Règles », « Nouvelle règle », « Tester », « Modifier », « Supprimer », l'interrupteur, « Marquer vu » et « Tout marquer vu » passent par `<Geste>` (`'super_admin'`) ; `viewer` et `support` ne déclenchent **aucune** requête vers `alert-rules`.
- Le compteur « à voir » de la colonne (entrée « Alertes ») et la ligne du bandeau de l'accueil lisent `summary` **du même cache**, invalidé par un acquittement.
- **Jamais d'URL de webhook** affichée hors du dialogue d'édition du `super_admin` ; la table et le journal montrent l'hôte ou le nom du canal.
- **Pas de régression** (`alerts.tsx`, TCK-600, TCK-1242, TCK-2216) : catalogue fermé fourni par l'API (pas de saisie libre), « Enregistrer » désactivé sans canal, erreur de l'API sous le formulaire, création active, modification sans `is_active` (sauf par l'interrupteur), « Tester » → « Test envoyé » ou l'erreur, suppression confirmée par « SUPPRIMER », états squelette / erreur avec « Réessayer » / vide.

## Delta à produire

- [x] La page à deux onglets ; le journal ; le panneau d'une alerte ; les règles enrichies ; l'interrupteur ; le dialogue par canal ; le téléphone.
- [x] Inventaire : geste d'« Alertes » ; compteur « à voir » de la colonne.
- [x] `alerts.tsx` retiré de la liste d'exceptions de la garde à cliquet de TCK-3037.
- [x] Références gelées de `console-alertes` a=a et entrée dans `references/retenues.json`.
- [x] Tests (harnais `rendre` / `doublerLApi()`) ; remplacer `Alerts.test.tsx`, ne pas empiler.

## Critères d'acceptation

- [x] AC1 — `viewer` ouvre `/super-admin/alerts` : onglet « Déclenchées » seul, « En lecture seule. », aucun « Marquer vu », aucune requête vers `alert-rules` (`await api.auRepos()`) ; il voit dans la colonne « Alertes » avec le compte de `summary`. Ablation : rendre l'onglet « Règles » sans `<Geste>` → la requête part et le test rougit.
- [x] AC2 — `super_admin` : « Marquer vu » sur une ligne « À voir » envoie `POST …/acknowledge`, la ligne passe « Vu », le compteur de la colonne baisse de 1 sans rechargement.
- [x] AC3 — Une alerte d'état résolue s'affiche « Réglée à HH:MM » et sort du filtre « À voir ».
- [x] AC4 — L'interrupteur d'une règle active envoie `PATCH {is_active: false}` et la ligne prend « Désactivée » ; « Modifier » puis « Enregistrer » sur une règle désactivée n'envoie pas `is_active`.
- [x] AC5 — Dialogue : cocher Slack fait paraître « Adresse du webhook Slack » seul ; une adresse e-mail invalide devient un jeton en erreur et bloque « Enregistrer » ; l'envoi range l'URL Slack et l'URL Discord dans `recipients.webhooks` et les adresses dans `recipients.emails`.
- [x] AC6 — À 390, la carte d'une alerte « À voir » a « Marquer vu » et le lien vers l'objet en cibles ≥ 44 px ; l'onglet « Règles » n'a ni « Nouvelle règle », ni crayon, ni corbeille.
- [x] AC7 — Aucune URL de webhook dans le DOM de l'onglet « Déclenchées » ni du panneau d'une alerte (jeu contenant une URL Discord à secret).

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3039.json` : les onze écrans de l'approche a, persona et route, état reproduit, rôles, zones identiques (coque, en-tête de page, onglets, puces), alias.
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau. — preuve : bloc Fidélité du ticket, repris par les PR #1735/#1736.
- [x] AC-F6 — À 1280, la table tient sans défilement horizontal ; à 1024 et 768, `scrollWidth − innerWidth = 0` et la table défile dans son conteneur. — Mesuré le 2026-12-04 (Chrome, `localhost:3001`, `console-super-admin`) : `/super-admin/alerts` à 1280, la table de 940 px tient dans sa boîte (débord de boîte 0, six colonnes visibles) ; à 1024 et 768, `scrollWidth − innerWidth = 0` (`innerWidth` 1024 et 768), « Détail » masqué, table dans une boîte qui défile. `/super-admin/alerts/rules` : à 1280, sept colonnes, débord de boîte 0 ; à 1024 et 768, document 0 et la table de 790 px défile dans sa boîte (106 et 128 px).

## Hors périmètre

- Le journal sur l'accueil seul (approche B) et les règles en matrice (approche C).
- La notification push d'une alerte (FB1, en attente du porteur).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **Deux onglets = deux routes** (ADR-0142 § 4, `SousNavigation`) : `/super-admin/alerts` (« Déclenchées », geste `platform.health.view`) et `/super-admin/alerts/rules` (« Règles », `super_admin`), gardées par `garderPageDeConsole`. L'inventaire passe « Alertes » à `platform.health.view` avec ces deux onglets et le compteur `alerts-to-see` (`CompteurDeColonne`, `super-admin-queues.ts`) : la colonne et la page lisent `summary` sous **la même clé** `['super-admin','alert-triggers','summary','to-see']`, que « Marquer vu » invalide (préfixe `alert-triggers`).
- Composants neufs `components/admin/super/alertes/` (journal + panneau `PanneauDroit` + cartes au téléphone ; règles + interrupteur + infobulle `last_failure` ; dialogue par canal) ; lectures `lib/queries/alertes.ts`. `alerts.tsx` et `Alerts.test.tsx` retirés ; exception retirée de la garde à cliquet (`PLAFOND` 29 → 28).
- Les règles ne sont lues qu'au `super_admin` (`enabled`), y compris le compte de l'onglet et « N règles veillent ». Puces de famille : jugées par le geste qui fait lire la famille (exploitation `health.view`, Radar `radar.operate`, argent et sécurité `super_admin`) — l'API ne dit pas lesquelles elle rend.
- Tests : `alertes/__tests__/alertes.test.tsx` (20, harnais `rendre`/`doublerLApi`), + `inventaire-console`, `gestes-des-ecritures`, `gestes-refuses.p228-04` (cas d'alerte déplacés). **Ablations** : lecture des règles sans `enabled` → AC1 rouge ; « Marquer vu » sans `<Geste>` → AC1 rouge ; restaurés (md5).
- **Écarts assumés** : au `viewer`/`support`, aucune rangée d'onglets (la brique n'en rend pas d'un seul onglet) ; « Envoyer un test » seulement en modification (l'API ne teste qu'une règle enregistrée, mise en file : « Test envoyé » compte les destinataires enregistrés, « Test refusé » = refus de l'API) ; « Active » du dialogue seulement à la création ; panneau 480 px (`PanneauDroit`) au lieu de 440 ; aucune « cause la plus fréquente » (liste blanche de `detail`). Le détail et le lien vers l'objet sont composés côté front depuis `detail`, `subject`, `actor` ; une URL de webhook n'est jamais affichée hors du champ d'édition (canal nommé), les URL non affichables (2ᵉ d'un canal, autre hôte) sont renvoyées telles quelles.
- **Fidélité** : références `console-alertes` a gelées, `retenues.json`, fiche `TCK-3039.json` (rôles, alias, écarts) ; à 1280, `debordementX` = 0 sur les deux routes (AC-F6 partiel : 1024 et 768 non mesurés) ; comparaisons AC-F2 à F5 non faites — la coque (TCK-3036) est en cours dans l'arbre ; zones à déclarer après elle.
- **Passe de fidélité 08 (2026-12-03)** : fiche au format de l'outil (`etend` TCK-3036, rôles `boiteDe`, personas `console-*`, écarts motivés). Corrigés : en-tête du téléphone « Alertes » sur les deux onglets, « Menu » en avant, puces de filtre retirées au téléphone (maquette a-0). Rapports : a-0 tél 31·23·7·7, 1440 54·46·22·9 (4,5 %) ; a-2 tél 30·24·0·7, 1440 54·84·20·8 ; a-9 tél 23·17·7·7, 1440 40·32·31·9 ; a-10 tél 27·17·8·5, 1440 50·33·28·9 ; zones de la coque ≤ 0,5 % au bureau. `balayer` 360/390/1440 sur `/alerts` et `/alerts/rules` : débord 0. Restent ouverts AC-F2 à F5 : l'en-tête de page au téléphone (`PageDeConsole`), les pastilles de `SousNavigation` et les tailles des briques partagées à densité ×0,9 (`PuceDeFiltre`, `DataTable`, `Button`) appartiennent à TCK-3037 — motifs dans la fiche ; AC-F6 1024/768 non re-mesuré.

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes (2026-12-03, coque, briques, coque gelée) : voir l'historique git. Le bloc ci-dessous reprend la clôture du 2026-12-04 et la vérifie par un relevé frais sur l'arbre courant (`takussan-web/.fidelite/CLO3C/`).

Relevés frais (passe CLO-08b), **les onze écrans** × téléphone 390, 1440, sans écriture en base : a-0 avec la doublure
`alertes-deux-a-voir.json` (deux alertes « à voir », comme la maquette) ; a-1 `ouvrir-alerte.js` (acquittement bloqué) ;
a-3 `nouvelle-regle.js` ; a-4 / a-5 `tester-envoye.js` / `tester-refuse.js` (le `fetch` du test répond sur place, 200
`queued` ou 500) ; a-6 / a-7 doublures `alertes-rien.json` / `alertes-aucune-regle.json` ; a-8 `chargement-journal.js`.
Fichiers : scratchpad du lot, `clo08b/`. Rapports : `takussan-web/.fidelite/CLO08b/TCK-3039-a-*`.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones de la coque |
|---|---|---|---|---|---|
| a-0 · 1440 (relevé du 13:00) | 61 | 43 | 18 · 6 | 4,33 | rail 0,09 · colonne 0,01 |
| a-0 · téléphone (relevé du 13:00) | 35 | 24 | 2 · 6 | 11,84 | en-tête 0,01 · onglets 0,43 |
| a-1 · 1440 | 58 | 49 | 22 · 8 | 8,93 | rail 0,09 · colonne 0,01 |
| a-1 · téléphone | 25 | 20 | 40 · 28 | 15,99 | — (panneau plein écran, choix écrit) |
| a-2 · 1440 | 59 | 73 | 26 · 5 | 6,06 | rail 0,09 · colonne 0,01 |
| a-2 · téléphone | 30 | 24 | 0 · 6 | 10,48 | en-tête 0,01 · onglets 0,43 |
| a-3 · 1440 | 59 | 92 | 39 · 9 | 13,6 | rail 0,09 · colonne 0,01 |
| a-3 · téléphone | 30 | 24 | 0 · 6 | 10,48 | en-tête 0,01 · onglets 0,43 (sans édition) |
| a-4 · 1440 | 59 | 95 | 37 · 11 | 14,2 | rail 0,09 · colonne 0,01 |
| a-4 · téléphone | 30 | 24 | 0 · 6 | 10,48 | en-tête 0,01 · onglets 0,43 (sans édition) |
| a-5 · 1440 | 59 | 95 | 37 · 11 | 12,39 | rail 0,09 · colonne 0,01 |
| a-5 · téléphone | 30 | 24 | 0 · 6 | 10,48 | en-tête 0,01 · onglets 0,43 (sans édition) |
| a-6 · 1440 | 60 | 10 | 0 · 4 | 0,82 | rail 0,09 · colonne 0,01 |
| a-6 · téléphone | 30 | 8 | 0 · 5 | 2,07 | en-tête 0,01 · onglets 0,43 |
| a-7 · 1440 (relevé du 12:55, `EmptyState`) | 60 | 15 | 0 · 4 | 1,13 | rail 0,09 · colonne 0,01 |
| a-7 · téléphone (relevé du 12:55, `EmptyState`) | 30 | 9 | 0 · 5 | 2,1 | en-tête 0,01 · onglets 0,43 |
| a-8 · 1440 | 56 | 12 | 0 · 14 | 18,3 | rail 0,09 · colonne 0,01 |
| a-8 · téléphone | 30 | 6 | 0 · 5 | 37,25 | en-tête 0,01 · onglets 0,43 |
| a-9 · 1440 | 44 | 28 | 31 · 6 | 4,36 | rail 0,09 · colonne 0,01 |
| a-9 · téléphone | 25 | 15 | 7 · 6 | 8,92 | en-tête 0,01 · onglets 0,34 |
| a-10 · 1440 | 54 | 29 | 28 · 6 | 4,42 | rail 0,17 · colonne 0,01 |
| a-10 · téléphone | 30 | 15 | 7 · 5 | 8,89 | en-tête 0,01 · onglets 0 |

Corrigés : « Tester » en bouton 28 px / 12 (`BoutonTester`, plus `Button`) ; pastille de canal 22 px / 12 ; ligne de
famille en `text-legende` (règles et journal) ; largeurs de colonnes de la maquette (`colgroup`, en rem) et `table-fixed`
sur les deux tables ; « Marquer vu » 28 px / 12 au bureau ; séparateur des puces `mx-2` ; états « Rien n'a sonné » et
« Aucune règle » à la maquette (carte 16/13 au bureau, sans carte 32 px / 15 au téléphone — a-6 et a-7 passent de 1,06 /
1,14 % à 0,82 / 0,72 % ; « Aucune règle » est depuis repassé par `EmptyState`, voir plus bas) ; aucune action d'en-tête au téléphone (un conteneur vide y laissait 12 px) ; panneau d'une alerte
à 14 px, têtes de section 12, prévenus et historique en lignes de texte au bureau (« 14:05 · Vu par … »).

Écarts acceptés, par catégorie :
- **1 · donnée** : comptes, noms, heures ; le refus du test (l'API met en file : refus simulé en 500, raison générique) ;
  au niveau Lecture/Support, exploitation (+ Radar) seule (exception du ticket).
- **2 · brique** (ADR-0142) : en-têtes de `DataTable` 11/600 capitales (maquette 12/500 — catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte) ; `Button` 32 px / 13 et bordure transparente
  (« Nouvelle règle », « Tout marquer vu » ; bordure résolu, lot fidélité 5) ; voile et position de `Dialog` (a-3 à a-5 ; lot fidélité 5 : 64 px du haut, la maquette dessine 56 px — catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte).
- **3 · encre opaque** : icônes crayon/corbeille, textes translucides.
- **4 · choix écrit** (Livraison) : panneau 480 px au lieu de 440 ; au téléphone, l'alerte ouverte est le `PanneauDroit`
  plein écran, pas une page « Alerte » (d'où 40 · 28 absents sur a-1 téléphone) ; aucune « cause la plus fréquente ».
- **5 · appariement** : cellule de la maquette contre pastille du produit (« E-mail », « jamais », « hier ») ; libellé
  d'événement dans un `button`.

AC-F4 **coché** : zones de la coque ≤ 0,5 % sur les 21 relevés où elles sont visibles (0,43 au plus ; a-1 téléphone : le
panneau plein écran les couvre). Ce que la clôture du matin laissait ouvert est classé depuis le gel de la coque
(ADR-0142, « La coque gelée ») :
- **a-7, état vide des règles (`EmptyState` variante `nue`, depuis `7fcb5bdcd`) — catégorie 2, brique partagée avec `/app`** :
  téléphone, cloche 24 px dans une pastille de 48 (`size-12 bg-muted`) contre cloche nue 32 px au trait 1,5 ; titre
  « Aucune règle. » 16 / 24 contre 15 / 22,5 ; phrase 14 contre 13 sur `max-w-xs` (269,9 contre 342 px), bloc 45 px plus
  bas (y 250 contre 205). Bureau : titre 14,4 contre 16, phrase 12,6 / 18 contre 13 / 19,5 sur 288 contre 345,6 px
  (`text-base` / `text-sm` de la brique à densité ×0,9), « Nouvelle règle » −6 px. La forme ne se règle pas depuis
  l'appelant (classes internes de `components/feedback/EmptyState.tsx`) et la brique sert `/app` à sa maquette ; la garde
  `check-feedback-states` interdit l'état vide fait main. Pixels : 2,1 % au téléphone, 1,13 % au bureau. — **résolu, lot fidélité 5** : au bureau, titre DM Sans 16 / 600 et phrase 13 / 19,5 ; la largeur de phrase (`max-w-md`, la maquette des alertes dessine 345,6 px) et la cloche nue 32 px du téléphone (les autres maquettes console, une vingtaine d'écrans au bureau et cinq au téléphone, dessinent le disque de 48 px que la brique sert) : catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : un seul état vide ; la maquette de famille s'en écarte.
- **Onglets de page** (`SousNavigation`) 14 px contre 12,6 au bureau, 44 px de cible au téléphone : catégorie 2 (ADR-0142,
  passe des briques et coque gelée : `console-alertes` est la seule maquette à garder les onglets de `chrome-app`).
- **`DataTable`** (en-tête 11 / 600 capitales, lignes 40 contre 52) et **`PuceDeFiltre`** (compte 13 / 500, encre inactive) :
  catégorie 2 et 3 (ADR-0142, passe des briques, « Compteur de `PuceDeFiltre` »).
- **a-8 (chargement)** : 18,3 / 37,25 % — le squelette est celui de `DataTable` (`EtatDeLecture`, brique) et il pulse
  (`animate-pulse`) : catégorie 2 ; la forme d'un squelette animé ne se compare pas au pixel.
- **Colonne** : encre du texte (« Accueil », « Rapports ») `foreground/80` contre opaque — catégorie 3 (ADR-0142, coque gelée).
- **Absents** : « Aller au contenu principal » (lien d'évitement), « Service dégradé » (pastille 7 × 7 du rail, coque),
  sous-titre `sr-only` sous la barre du téléphone (ADR-0142, `data-tete-sous-la-barre`), « table des alertes » (rôle de
  la fiche : la maquette a-7 n'a pas de table) — chacun a son motif ici ou dans la fiche.

**AC-F2 et AC-F3 cochés** : sur les 22 relevés, chaque écart est classé (catégories 1 à 5 ci-dessus) ou corrigé, chaque
absent a son alias ou son motif. Rapports frais : `takussan-web/.fidelite/CLO3C/3039-a7-*`, `CLO3C/TCK-3039-a0-*`.

#### AC-F5 — preuve complète (clôture finale, 2026-12-04)

Le tableau ci-dessus porte les onze écrans × téléphone et 1440 (les deux appareils de la référence gelée : `console-alertes` n'a pas de 1280). **Rideaux** : `takussan-web/.fidelite/CLO08b/TCK-3039-a-<e>-<appareil>/rideau.html` (non versionné) ; a-0 (relevé du 13:00) : `takussan-web/.fidelite/CLO3C/TCK-3039-a0-<appareil>/rideau.html` ; a-7 (`EmptyState`, 12:55) : `takussan-web/.fidelite/CLO3C/3039-a7-1440/rideau.html` et `…/3039-a7-tel/rideau.html`.
