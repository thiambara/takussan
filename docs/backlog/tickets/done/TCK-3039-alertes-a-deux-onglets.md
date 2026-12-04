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
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1280, la table tient sans défilement horizontal ; à 1024 et 768, `scrollWidth − innerWidth = 0` et la table défile dans son conteneur.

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

### Fidélité (passe du 2026-12-03)

> **Décision de la session (2026-12-03, déléguée)** — le voile des dialogues (`bg-scrim/10 backdrop-blur-xs` contre
> `bg-foreground/30` sans flou dans la maquette) et la bordure transparente de 1 px de `Button` viennent des primitives
> `components/ui` que la console **partage avec `/app`** (ADR-0142 § 3), où elles tiennent la fidélité de ses propres
> maquettes. Écart **accepté** : il explique les 98 % de la colonne et du rail sous un dialogue ; il ne se corrige pas
> par une variante propre à la console.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones de la coque |
|---|---|---|---|---|---|
| a-0 · téléphone | 35 | 19 | 7 · 7 | 14,19 | en-tête 0,01 · onglets 0,43 |
| a-0 · 1440 | 55 | 45 | 22 · 9 | 4,86 | rail 0,09 · colonne 0,41 |
| a-1 (détail) · téléphone | 25 | 20 | 40 · 30 | 16,2 | en-tête 12,45 · onglets 8,34 (feuille ouverte) |
| a-1 (détail) · 1440 | 55 | 52 | 22 · 15 | 9,37 | rail 0,09 · colonne 0,41 |
| a-2 · téléphone | 30 | 24 | 0 · 7 | 11,72 | en-tête 0,01 · onglets 0,43 |
| a-2 · 1440 | 55 | 83 | 20 · 8 | 6,43 | rail 0,09 · colonne 0,41 |
| a-3 · téléphone | 30 | 24 | 0 · 7 | 11,72 | en-tête 0,01 · onglets 0,43 |
| a-3 (nouvelle règle) · 1440 | 55 | 102 | 33 · 13 | 82,3 | rail 98 · colonne 98,6 (voile flouté) |
| a-4 (essai envoyé) · 1440 | 55 | 105 | 31 · 15 | 81,02 | rail 98 · colonne 98,6 (voile flouté) |
| a-5 (essai refusé) · 1440 | 55 | 105 | 31 · 15 | 80,12 | rail 98 · colonne 98,6 (voile flouté) |
| a-6 (aucune déclenchée) · téléphone | 30 | 8 | 0 · 6 | 3,4 | en-tête 0,01 · onglets 0,43 |
| a-6 (aucune déclenchée) · 1440 | 55 | 15 | 0 · 5 | 1,08 | rail 0,09 · colonne 0,41 |
| a-7 (aucune règle) · téléphone | 30 | 9 | 0 · 6 | 2,95 | en-tête 0,01 · onglets 0,43 |
| a-7 (aucune règle) · 1440 | 55 | 20 | 0 · 5 | 1,06 | rail 0,09 · colonne 0,41 |
| a-9 · téléphone | 23 | 17 | 7 · 7 | 9,38 | en-tête 0,01 · onglets 0,34 |
| a-9 · 1440 | 41 | 31 | 31 · 9 | 4,24 | rail 0,09 · colonne 0,27 |
| a-10 · téléphone | 28 | 17 | 7 · 5 | 9,36 | en-tête 0,01 · onglets 0 |
| a-10 · 1440 | 51 | 32 | 28 · 9 | 4,28 | rail 0,17 · colonne 0,28 |

États a-1, a-3 à a-7 reproduits dans la page (clic, listes vidées et réponse de l'essai simulées dans `fetch`) — aucun essai envoyé, aucune donnée écrite. Corrigés dans cette passe : pastilles d'état (« À voir », « Vu », « Résolue ») à 22 px et 12 px fixes comme la maquette, coche trait 2 ; carte d'alerte du téléphone : titre 15 px, ligne 13 px, « Prévenus » `leading-normal`, coche trait 2, boutons « Voir… » et « Marquer vu » à 15 px et de largeur égale (`basis-0`). Tests `alertes.test.tsx` 20/20.

Écarts acceptés (en plus de ceux de la fiche) :
- Données de la base de dev (événements, prévenus, heures) : une partie des « absents » de chaque côté.
- Voile des dialogues de `components/ui` (flou) : zones de la coque à 98 % sous le dialogue de règle (a-3 à a-5) et au téléphone sous la feuille de détail (a-1) — écart de brique signalé.
- Tailles des briques partagées à densité ×0,9 (`DataTable` en-têtes 10,8, `Button` 12,6, `SousNavigation` 14) : TCK-3037.
- a-8 (chargement) non atteignable par l'outil : couvert par les tests.

AC-F4 non coché (zones sous dialogue). AC-F2/F3/F5 restent ouverts. Rapports : `takussan-web/.fidelite/TCK-3039/`.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 55 conformes · 45 écarts · 4,86 % (avant : 55 · 45 · 4,86 %) ; a-0 téléphone 35 conformes · 19 écarts · 14,27 % (avant : 35 · 19 · 14,19 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevés frais : a-0, a-2, a-9, a-10, a-3 (dialogue « Nouvelle règle » ouvert par le perturbateur) × téléphone, 1440.
Rapports : `takussan-web/.fidelite/CLO08/TCK-3039-a-*`.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones de la coque |
|---|---|---|---|---|---|
| a-0 · 1440 | 58 | 42 | 22 · 6 | 4,83 | rail 0,09 · colonne 0,01 |
| a-0 · téléphone | 33 | 21 | 7 · 6 | 14,31 | en-tête 0,01 · onglets 0,43 |
| a-2 · 1440 | 58 | 80 | 20 · 5 | 6,54 | rail 0,09 · colonne 0,01 |
| a-2 · téléphone | 30 | 24 | 0 · 6 | 11,36 | en-tête 0,01 · onglets 0,43 |
| a-3 · 1440 | 58 | 99 | 33 · 9 | 82,22 | rail 98 · colonne 98,99 (voile) |
| a-3 · téléphone | 30 | 24 | 0 · 6 | 11,36 | en-tête 0,01 · onglets 0,43 (sans édition au téléphone, comme la maquette) |
| a-9 · 1440 | 44 | 28 | 31 · 6 | 4,39 | rail 0,09 · colonne 0,01 |
| a-9 · téléphone | 25 | 15 | 7 · 6 | 8,91 | en-tête 0,01 · onglets 0,34 |
| a-10 · 1440 | 54 | 29 | 28 · 6 | 4,46 | rail 0,17 · colonne 0,01 |
| a-10 · téléphone | 30 | 15 | 7 · 5 | 8,88 | en-tête 0,01 · onglets 0 |

Corrigés (vérifiés au relevé frais) : puces du journal en `taille="sm"` — hauteur 30 et marges 10,8 conformes (étaient
32,4 / 12,6) ; leurs positions restent décalées (x −10,4, y +15,6, voir plus bas) ; « 30 derniers jours » en `text-detail`
(taille et interligne conformes ; reste la largeur +7,2 = le `pl-2` compté dans le nœud, bord droit identique) ; trait 2 des
icônes de la table des règles (`stroke-2` : `Send`, `CircleAlert`, `Mail`, `Pencil`, `Trash2`, `Plus` — plus aucune ligne
« trait » au rapport de a-2).

AC-F4 **décoché** : zones de la coque ≤ 0,5 % sur les cinq écrans relevés (sous le dialogue de a-3 au bureau : voile de
`ui/Dialog`, cat. 2) ; a-1, a-4, a-5, a-6, a-7, a-8 ne sont pas relevés, donc pas prouvés. AC-F2 et AC-F3 **restent
ouverts** — ce qui reste, exactement :
- `SousNavigation` (« Déclenchées », « Règles ») 14 px contre 12,6 dans cette maquette — les autres familles (f13 santé)
  dessinent 14 : incohérence des maquettes, à trancher à la valeur majoritaire et à écrire ; elle décale le journal de 15,6 px
  (« y » des puces et de la table).
- Puces : interligne 18,6 contre 19,5 (`text-ui` sous la puce `sm`).
- En-têtes de la table des règles 11/600 capitales (`DataTable` de la console, ADR-0142 amendement) contre 12/500 de cette
  maquette — même incohérence, à écrire comme acceptée.
- « Tester » 32 px / 13 contre 28 / 12 (bouton `sm` de la maquette) ; canal « E-mail » pastille (fond `muted`, rayon 7,2)
  contre cellule sans fond ; « À voir » de `SousNavigation` : pastille ambre contre cellule.
- États a-1, a-4 à a-8 non relevés dans cette passe : a-1 (une alerte ouverte) et a-4/a-5 (test envoyé / refusé) demandent
  un perturbateur par écran, non écrit (« Tester » appelle l'API ; il faudrait répondre sur place, sans écrire) ; a-6 « Rien n'a
  sonné » et a-7 « Aucune règle » exigent de supprimer des lignes ; a-8 (chargement) : `--bloquer` rend l'état d'erreur, pas le
  chargement (la lecture passe par le BFF du navigateur).
