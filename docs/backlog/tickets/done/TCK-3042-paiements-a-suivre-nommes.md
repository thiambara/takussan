---
id: TCK-3042
title: "Paiements : la file « à suivre » honnête et nommée — 30 jours et « Tout » par défaut, agence, bien et locataire, retard, total, « sans fournisseur » compté ; les notifications des fournisseurs en onglet, canal paiement seul"
status: done
phase: P1
family: full
estimate: L
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3041]
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#63-integrationwebhooklog-"
tags: [front, back, console, super-admin, argent, paiements, webhooks, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le super-admin sait **en une lecture** combien d'argent n'est pas arrivé sur les 30 derniers jours, **chez qui** (agence, bien, locataire), depuis combien de jours, et quelle agence appeler ; la page ne dit plus « Rien à suivre » quand 9 échéances sont en retard. Chantier A de l'[audit 10](../../../qa/audit-ux-2026-11/10-console-argent.md#1-paiements--super-adminpayments) ; décisions **1a** (notifications en onglet, canal paiement seul), **6a** (lecture, chaque ligne nommée et liée, la relance reste à l'agence), **7a** (montants) retenues.

## Contrat de données

**Re-mesurer chaque affirmation avant d'implémenter** (relevé du 2026-12-03, par lecture).

Aujourd'hui : `GET /api/admin/payments` (`PaymentSupervisionController::index`, `admin.php` « payments ») rend par ligne `type, reason, id, reference_number, status, provider, amount, currency, agency_id, event_at, due_date`, tri `event_at` décroissant, fenêtre par défaut 30 jours ; `GET /api/admin/payments/summary` rend `last_7_days` / `last_30_days` × fournisseur × `{failed, late, unmatched}` et **ignore les lignes sans fournisseur** (`whereNotNull('p.provider')`) ; `restitution échue` (`refund_due`) n'y est pas compté. Journal : `GET /api/admin/webhook-logs` (+ `replay` sous second facteur, `ProtectedActions`). Routes au `super_admin` seul (aucun geste déclaré).

**API (prescriptif, additif — aucun champ existant ne change de sens) :**

- `index` : chaque ligne gagne `agency: {id, name}`, `property: {id, title} | null`, `counterparty: {name} | null` (locataire du bail pour une échéance ou une restitution, voyageur pour une réservation — le **nom seul**, ni téléphone ni e-mail), `days_late: int | null` (jours entiers depuis `due_date` à l'heure de Dakar, `null` sans échéance). Résolus par jointure dans `leaseBase` / `bookingBase`, **sans N+1** (test qui compte les requêtes).
- `index` : `sort` en liste blanche `-days_late` (défaut quand `filter[status]` est absent : retard décroissant, puis montant décroissant), `-amount`, `-event_at` ; `meta.totals: [{currency, amount, count}]` sur **tout** l'ensemble filtré (pas la page).
- `summary` : par fenêtre, `totals: {late, failed, refund_due, unmatched}` chacun `{count, amount}` (montant par devise, chaîne décimale ; `unmatched` sans montant), et la clé fournisseur `none` (« sans fournisseur ») pour les lignes dont le fournisseur est inconnu. `by_provider` reste rendu tel quel (compatibilité).
- `webhook-logs` : inchangé ; la page fixe `filter[channel]=payment`.
- Tests : `PaymentSupervisionTest` (une ligne par motif sur un jeu connu : agence, bien, locataire, retard ; « sans fournisseur » compté ; totaux), et l'ablation du `whereNotNull` (retirer la clé `none` → rouge).

## Direction UX / Artistique

- Maquette : `/fr/playground/maquettes?p=console-f10-paiements&a=a` — écrans « À suivre (tout, 30 jours) », « Liste “Fournisseur” ouverte », « Filtre “Restitutions échues” », « Notifications des fournisseurs (au téléphone : la file) », « Rejouer une notification non appariée », « Chargement », « Rien à suivre (sous “Tout” seulement) », « Erreur de lecture », « Niveau Lecture : réservé » ; dans la coque de TCK-3036 — **référence de fidélité non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- `PageDeConsole` (TCK-3037) : titre « Paiements », sous-titre « L'argent qui n'arrive pas, sur les 30 derniers jours. », « à jour à HH:MM », liste de période (7 / 30 derniers jours, défaut **30**) ; onglets « À suivre » (compte) · « Notifications des fournisseurs » (compte des non appariés).
- **Quatre chiffres-filtres** en tête (remplacent la table « Par fournisseur ») : En retard (montant) · En échec (montant, plus ancien) · Restitutions échues · Non appariés (« voir l'onglet ») ; un clic filtre, un second revient à « Tout ».
- Table : Agence (gras) · Bien · locataire · Type · Échéance · Retard (« 28 j », `warning`) · Fournisseur (« Sans fournisseur » en italique, pastille « échec ») · Montant (`kind: 'montant'`, TCK-3041) · chevron ; total en pied (« Total des 9 lignes : 12 640 000 F ») ; la ligne mène à `/super-admin/agencies/{id}`. Plus de colonne Statut brute (« late »).
- Groupes de filtres **libellés** (« Fournisseur : Tous ▾ » en liste) : plus deux « Tous » côte à côte.
- État vide : seulement sous « Tout », et il dit ce qui a été cherché (« Rien à suivre sur les 30 derniers jours ») — jamais « ni en retard » quand seul « En échec » est filtré.
- Onglet « Notifications des fournisseurs » : rétention et masquage dits, « Non appariés seulement », colonnes Reçue · Fournisseur · État · Détail · Identifiant du fournisseur ; « webhook », « HTTP » en infobulle (`Terme`) ; « Rejouer » → dialogue de la maquette (phrase **REJOUER**, « un paiement déjà réglé ne l'est pas deux fois », « F CFA » en toutes lettres), second facteur.
- **Téléphone** : chiffres en grille 2 × 2, lignes de 64 px (agence, montant à droite, « en retard de 28 j » dessous) ; **aucun rejeu** au téléphone.
- `<title>` « Paiements · Console Takussan » (`generateMetadata`). Textes `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Noms, montants, comptes | ceux de l'API | donnée |
| Ligne vers « la fiche de l'agence avec le bail en tête » | la fiche `/super-admin/agencies/{id}` seule | Tranché à la rédaction : l'ancre sur le bail dépend de la fiche de la famille 09 ; elle s'ajoute quand la fiche l'offre |

## Contraintes strictes (métier)

- **Le geste avant le lien** : page `'super_admin'` dans l'inventaire (TCK-3035, déjà) ; `viewer` et `support` reçoivent « Réservé » (TCK-3037) **sans** filtres ni requête ; « Rejouer » passe par `<Geste>` et `payments.tsx` **quitte la liste d'exceptions** de la garde à cliquet.
- **SMS et WhatsApp** (décision 1a) quittent cette page pour Santé (famille 13). **Tranché à la rédaction** : le filtre Canal ne disparaît d'ici que si la lecture des accusés SMS/WhatsApp est fusionnée côté Santé ; sinon il reste, replié (« Autres canaux »), écart écrit dans la PR. Aucun accusé ne devient illisible dans la console.
- La pastille de la colonne vaut le chiffre « À suivre » de la page (même source, `payments/summary`, 30 jours) — le nombre d'une file est celui qu'on trouve en cliquant.
- **Pas de régression** (inventaire de l'audit) : motifs En échec / En retard / Restitution échue ; filtre fournisseur ; 20 par page et pagination ; référence en chasse fixe ; type traduit ; rétention et masquage dits ; « Non appariés seulement » ; statut « Non apparié » quand traité sans correspondance ; rejeu sous phrase + second facteur, résultat « Webhook rejoué : Traité. » ou erreur, invalidation de la console ; squelettes par section.

## Delta à produire

- [x] API : champs nommés, `days_late`, tri, `meta.totals`, `summary.totals` et clé `none` ; tests.
- [x] Front : `payments.tsx` refait dans `PageDeConsole` (onglets, chiffres-filtres, table, total, onglet des notifications, dialogue de rejeu) ; `<Geste>` ; `generateMetadata`.
- [x] Références gelées de `console-f10-paiements` a=a et entrée dans `references/retenues.json`.
- [x] Tests front (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — Jeu connu (9 échéances en retard dont une sans fournisseur, aucune en échec) : à l'ouverture, sans clic, la page affiche 9 lignes, « En retard 9 », le total « 12 640 000 F », et **pas** « Rien à suivre ». Ablation : remettre le défaut « En échec » → rouge.
- [x] AC2 — Chaque ligne affiche le nom de l'agence et du bien ; la ligne « LPY-QVISQG » affiche « Sans fournisseur » et est comptée dans « En retard » (9, pas 8).
- [x] AC3 — Aucune cellule n'affiche une valeur brute de statut (`late`, `failed`) ; aucun « Agence #… ».
- [x] AC4 — Filtre « En échec » sans résultat : la table dit « Aucun paiement en échec sur les 30 derniers jours » — jamais « ni en retard ».
- [x] AC5 — `support` sur `/super-admin/payments` : « Réservé », zéro requête vers `/api/admin/payments*` ni `webhook-logs` (`await api.auRepos()`). Ablation : retirer la garde → la lecture part, rouge.
- [x] AC6 — Rejeu : le bouton n'existe pas au téléphone ; au bureau, « Rejouer » exige la phrase puis le second facteur (ordre inchangé) ; la garde à cliquet est verte sans `payments.tsx` dans ses exceptions.
- [x] AC7 — API : un `viewer` reçoit 403 sur `index`, `summary` (non-régression de `PlatformRoutesDefaultDenyTest`) ; une ligne de réservation a `days_late: null`.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3042.json` : les neuf écrans de l'approche a, persona et route, état reproduit, rôles des composants de données, zones identiques (coque, en-tête de page), alias ; références **gelées par ce ticket** (`fidelite geler`).
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280 la table tient sans défilement horizontal (la colonne Bien · locataire tronque) ; à 360, 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- Des gestes vers le locataire ou l'agence (relance, notification) : décision 6a, la relance reste à l'agence.
- La lecture des accusés SMS/WhatsApp dans Santé (famille 13).
- La variante « Grouper par agence » (approche B).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **API** (`PaymentSupervisionService`, contrôleur, requête) : `agency`, `property`, `counterparty` (nom seul), `days_late` (date de Dakar liée, `null` sans échéance ou non échue) par jointures externes ; `sort` en liste blanche (`-days_late` NULLS LAST puis montant, départage `type`) ; `meta.totals` ; `filter[status]` en liste (`failed,late`), `filter[provider]=none`, `filter[days]=7|30` (bornes du résumé). `summary` : clé `none`, et `data.totals.last_{7,30}_days` (compte, montant par devise, `oldest_at` ; `unmatched.latest_at`). Tests `PaymentSupervisionTest` (+4), requêtes comptées (2 = 10 lignes), ablation du `whereNotNull` → rouge.
- **Front** : `payments.tsx` (coque, onglets en URL, fenêtre), `paiements/FileASuivre.tsx`, `paiements/NotificationsDesFournisseurs.tsx` (rejeu sous `<Geste>`, phrase puis second facteur), page serveur gardée + `generateMetadata` ; `DataTable` gagne `pied` ; pastille de la colonne = « À suivre » 30 j, même clé (`CLE_RESUME_DES_PAIEMENTS`, `super-admin-coque.ts`). `payments.tsx` sort de la garde à cliquet. Tests : `paiements/__tests__/paiements.test.tsx` (14, remplace `PaymentsConsole.test.tsx`).
- **Ablations (rouge puis restauré, md5)** : défaut `failed` (6 rouges), geste de page élargi (2), onglet des notifications au téléphone (1), `<Geste>` retiré (1).
- **Écarts assumés** : « Tout » = en retard + en échec (les restitutions comptées à part, comme la maquette ; l'appel sans `filter[status]` garde son sens) ; `totals` sous `data.totals` et non dans chaque fenêtre (les fenêtres restent des cartes de fournisseurs) ; filtre Canal gardé, replié (Santé ne lit pas les accusés SMS/WhatsApp) ; pas d'encadré « Ce que Wave a annoncé » (corps jamais lu) ; détails « Wave · » et « · Teranga Résidences » des chiffres absents de l'API. Fiche `fidelite/TCK-3042.json`.
- **Non fait** : AC-F2 à F5 (relevé comparé écran par écran) — captures de contrôle 1440/1280/390 seulement ; à 1280 la table tient (`scrollWidth − innerWidth = 0`).

### Fidélité (passe du 2026-12-03)

Relevé `releve` puis `compare` de chaque écran de la fiche, à 390 × 844, 1440 × 900 et 1280 × 900. Le balayage final a tourné en série (`--attente 2500`), après la dernière correction.

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels |
|---|---|---|---|---|---|
| a-0 À suivre (tout, 30 jours) | telephone | 17 | 14 | 1 + 8 | 11 % |
| a-0 À suivre (tout, 30 jours) | bureau-1440 | 35 | 54 | 36 + 7 | 7.19 % |
| a-0 À suivre (tout, 30 jours) | bureau-1280 | 35 | 54 | 36 + 7 | 7.21 % |
| a-1 Liste « Fournisseur » ouverte | telephone | 17 | 14 | 1 + 8 | 11 % |
| a-1 Liste « Fournisseur » ouverte | bureau-1440 | 35 | 58 | 36 + 9 | 8.05 % |
| a-1 Liste « Fournisseur » ouverte | bureau-1280 | 35 | 58 | 36 + 9 | 8.18 % |
| a-2 Filtre « Restitutions échues » | telephone | 17 | 7 | 8 + 11 | 9.54 % |
| a-2 Filtre « Restitutions échues » | bureau-1440 | 33 | 20 | 13 + 10 | 2.8 % |
| a-2 Filtre « Restitutions échues » | bureau-1280 | 33 | 20 | 13 + 10 | 2.96 % |
| a-3 Notifications des fournisseurs (au téléphone : la file) | telephone | 17 | 14 | 1 + 8 | 11 % |
| a-3 Notifications des fournisseurs (au téléphone : la file) | bureau-1440 | 30 | 39 | 17 + 11 | 4.75 % |
| a-3 Notifications des fournisseurs (au téléphone : la file) | bureau-1280 | 30 | 39 | 17 + 11 | 4.98 % |
| a-4 Rejouer une notification non appariée | telephone | 17 | 14 | 1 + 8 | 11 % |
| a-4 Rejouer une notification non appariée | bureau-1440 | 30 | 30 | 32 + 15 | 94.42 % |
| a-4 Rejouer une notification non appariée | bureau-1280 | 30 | 30 | 32 + 15 | 93.89 % |
| a-5 Chargement | telephone | 17 | 14 | 1 + 8 | 11 % |
| a-5 Chargement | bureau-1440 | 30 | 10 | 0 + 50 | 6.98 % |
| a-5 Chargement | bureau-1280 | 30 | 10 | 0 + 50 | 6.83 % |
| a-6 Rien à suivre (sous « Tout » seulement) | telephone | — | — | — | non relevé : file vide — il faudrait supprimer les paiements de la base de dev (interdit : ajout seulement) |
| a-6 Rien à suivre (sous « Tout » seulement) | bureau-1440 | — | — | — | non relevé : file vide — il faudrait supprimer les paiements de la base de dev (interdit : ajout seulement) |
| a-6 Rien à suivre (sous « Tout » seulement) | bureau-1280 | — | — | — | non relevé : file vide — il faudrait supprimer les paiements de la base de dev (interdit : ajout seulement) |
| a-7 Erreur de lecture | telephone | 14 | 2 | 13 + 14 | 7.68 % |
| a-7 Erreur de lecture | bureau-1440 | 30 | 12 | 2 + 14 | 1.32 % |
| a-7 Erreur de lecture | bureau-1280 | 30 | 12 | 2 + 14 | 1.43 % |
| a-8 Niveau Lecture : réservé | telephone | 14 | 5 | 0 + 8 | 3.14 % |
| a-8 Niveau Lecture : réservé | bureau-1440 | 16 | 14 | 2 + 8 | 2.23 % |
| a-8 Niveau Lecture : réservé | bureau-1280 | 16 | 14 | 2 + 8 | 2.51 % |

**Corrections de cette passe** (jetons seulement) :

- Petit texte à 12 px : `text-[0.75rem]` au lieu de `text-xs`, qui donne 10,8 px à la densité ×0,9.
- Tuiles chiffrées alignées sur la maquette (graisse, interligne 1,5, chasse du titre au bureau seulement).
- Corps de table à `text-ui` (13 px) et onglets à `text-onglet`.
- Cellule du total à `text-onglet`.
- `pl-4` et `pr-4` aux bords de la table.
- Barre de filtres à `text-ui`.
- Chevron sur les lignes du téléphone.

**Écarts propres à l'écran :**

- **a-4, reste (AC-F3)** : le dialogue de rejeu n'a pas le bloc « Ce que Wave a annoncé ». Pour l'afficher, il faut lire la charge utile du fournisseur et ajouter des clés de traduction ; c'est un contenu à livrer, hors d'une passe de fidélité.
- **a-4, bureau** : 94 % de pixels et zone à 97 %. Ce sont le voile et la position du `ui/Dialog` (écart de brique) : la maquette laisse la page lisible derrière un dialogue ancré en haut.
- **a-1** : la liste « Fournisseur » ouverte est la liste de `ui/Select`, qui n'a pas de coche (écart de brique).
- **a-5** : le chargement n'est pas reproductible, car les données arrivent avant le relevé. L'écran rendu est donc la page chargée.

**Écarts acceptés, communs à la famille 10 :**

- **Encre douce** de la navigation de la coque et des compteurs (`rgb(76,70,65)` contre `foreground/80`, translucide dans la maquette) : acceptée, TCK-658.
- **Données de la base de dev** : montants, comptes, noms et dates diffèrent de ceux de la maquette, ainsi que les largeurs et positions qui en découlent. Les relevés comparent la mise en forme, pas les valeurs.
- **Téléphone, +80 px vertical** : `PageDeConsole` ajoute le titre de page sous la barre du téléphone. C'est un écart de brique.
- « Aller au contenu principal » et « Service dégradé » : éléments de la coque, absents de la maquette.

**Écarts de brique, signalés et non corrigés ici :**

- `ui/Button` : la maquette (`BoutonConsole`) a h 32, 13 px, rayon 7,2, sans bordure ; le produit a h 28,8, 12,6 px, rayon 9, avec bordure.
- `ui/Select` : le déclencheur a h 28,8, rayon 9, bordure `rgb(145,134,114)`, 12,6 px, graisse 400 ; la maquette a h 32, rayon 7,2, bordure `--border`, 13 px, graisse 500 et une icône de 12,6 px au trait 2. Dans la liste, les éléments n'ont pas de coche et le fond sélectionné diffère.
- `ui/Dialog` : le produit est centré, d'environ 345 px ; la maquette mesure 560 px, est ancrée en haut et a un en-tête bordé.
- `DataTable` : un anneau et une ombre au lieu d'une bordure.
- `console/StatusBadge` : bordé et de taille différente ; la pastille de la maquette a h 22, px-2, 12 px, sans bordure.
- **Traits lucide** de 1,5 (bureau) et 1,75 (téléphone) au lieu de 2.
- `PageDeConsole` : 21,6 px de la tête au contenu au lieu de 18 (+3,6 px).
- `EtatDeLecture` / `LectureIndisponible` : icône `cloud-off` au lieu de `circle-alert` et du bouton « Réessayer » à `rotate-cw`.
- `PageReservee` : le titre diffère et le bouton « Ouvrir les rapports » manque.
- **Zone identique** (AC-F4) : elle couvre la tête de page seule et exclut la coque, qui appartient à un autre agent. Pour vérifier qu'elle détecte bien les écarts, un relevé de Paiements a été comparé à la référence de Reversements : 7,79 % au bureau et 6,55 % au téléphone.

**Critères AC-F après la passe** : AC-F2 et AC-F3 restent ouverts : des écarts de brique sont signalés mais pas résorbés, et a-4 n'a pas le bloc « Ce que Wave a annoncé ». AC-F4 reste ouvert : zone à 97 % sur a-4 au bureau (voile du dialogue). AC-F5 reste ouvert : a-6 n'est pas relevé.

Rapports, côte-à-côte et rideaux : `takussan-web/.fidelite/TCK-3042/` (`a-<écran>-<appareil>/rideau.html`).

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 45 conformes · 44 écarts · 6,36 % (avant : 35 · 54 · 7,19 %) ; a-0 téléphone 17 conformes · 14 écarts · 10,51 % (avant : 17 · 14 · 11 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

**Écart de page fermé (2026-12-03, passe des quatre écarts)** — a-4, le bloc « Ce que Wave a annoncé » est livré. **Aucun changement d'API** : `IntegrationWebhookLogResource` sert déjà `payload`, la vue EXPURGÉE (liste blanche de `WebhookPayloadRedactor` : pour Wave `data.amount`, `data.currency`, `data.payment_status`, `data.client_reference`) et `payload` est un champ permis ; le front ne le demandait pas. `WEBHOOK_LOG_FIELDS` le demande, et le dialogue de rejeu en tire « Paiement reçu de 180 000 F CFA · référence marchande « SEJ-ALM-1123 » · aucun paiement ne lui correspondait à la réception ». Montant pour Wave et Orange Money seulement (francs CFA entiers, `WaveDriver` / `OrangeMoneyDriver`), jamais pour Lemon Squeezy (autre devise) ; aucun bloc pour un corps tronqué, un autre canal, ou une vue sans montant ni référence. Clés `superAdmin.paiements.notifications.dialogue.annonce.*` (fr/en/wo, wo = fr). Tests : `paiements.test.tsx` (le bloc, et son absence sur un corps tronqué), rouges avant, verts après. Relevé avec une notification Wave non appariée posée dans la base de dev puis retirée (script d'annulation joué) : a-4 bureau 1440 · 32 conformes · 28 écarts · 32 + 15 absents · 93,28 % ; bureau 1280 · 32 · 28 · 92,6 % (le pourcentage reste le voile et la position de `ui/Dialog`, écart de brique). Écart accepté : la fin de phrase de la maquette (« aucune réservation de ce montant au moment de la réception ») n'est calculée nulle part ; le bloc dit ce que l'API sait, `matched_count = 0`. AC-F3 n'a plus ce reste. Rapports : `takussan-web/.fidelite/TCK-3042/ecarts4/`.

### Fidélité (clôture du 2026-12-04)

Relevés sur l'arbre courant, fiche étendant `TCK-3036.json` (coque), rapports : `takussan-web/.fidelite/TCK-3042/clo/`.

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels | Zones (rail · colonne · tête / en-tête · onglets) |
|---|---|---|---|---|---|---|
| a-0 À suivre (tout, 30 jours) | telephone | 33 | 17 | 0 + 6 | 11.3 % | 0.01 % · 0.43 % |
| a-0 À suivre (tout, 30 jours) | bureau-1440 | 113 | 28 | 21 + 4 | 5.21 % | 0.09 % · 0.07 % · 0 % |
| a-0 À suivre (tout, 30 jours) | bureau-1280 | 113 | 28 | 21 + 4 | 5.02 % | 0.09 % · 0.07 % · 0 % |
| a-1 Liste « Fournisseur » ouverte | telephone | 33 | 17 | 0 + 6 | 11.3 % | 0.01 % · 0.43 % |
| a-1 Liste « Fournisseur » ouverte | bureau-1440 | 112 | 33 | 21 + 6 | 6.33 % | 0.09 % · 0.07 % · 0 % |
| a-1 Liste « Fournisseur » ouverte | bureau-1280 | 112 | 33 | 21 + 6 | 6.28 % | 0.09 % · 0.07 % · 0 % |
| a-2 Filtre « Restitutions échues » | telephone | 33 | 9 | 8 + 9 | 9.03 % | 0.01 % · 0.43 % |
| a-2 Filtre « Restitutions échues » | bureau-1440 | 77 | 13 | 13 + 8 | 1.68 % | 0.09 % · 0.07 % · 0 % |
| a-2 Filtre « Restitutions échues » | bureau-1280 | 77 | 13 | 13 + 8 | 1.79 % | 0.09 % · 0.07 % · 0 % |
| a-3 Notifications des fournisseurs (au téléphone : la file) | telephone | 33 | 17 | 0 + 6 | 11.3 % | 0.01 % · 0.43 % |
| a-3 Notifications des fournisseurs (au téléphone : la file) | bureau-1440 | 65 | 44 | 14 + 8 | 4.8 % | 0.09 % · 0.07 % · 0 % |
| a-3 Notifications des fournisseurs (au téléphone : la file) | bureau-1280 | 65 | 44 | 14 + 8 | 5.1 % | 0.09 % · 0.07 % · 0 % |
| a-4 Rejouer une notification non appariée | telephone | 33 | 17 | 0 + 6 | 11.3 % | 0.01 % · 0.43 % |
| a-4 Rejouer une notification non appariée | bureau-1440 | 65 | 36 | 28 + 11 | 93.18 % | 98 % · 98.64 % · 96.94 % |
| a-4 Rejouer une notification non appariée | bureau-1280 | 65 | 36 | 28 + 11 | 92.51 % | 98 % · 98.64 % · 96.96 % |
| a-5 Chargement | telephone | 33 | 17 | 0 + 8 | 11.41 % | 0.01 % · 0.43 % |
| a-5 Chargement | bureau-1440 | 64 | 12 | 1 + 49 | 6.95 % | 0.09 % · 0.14 % · 0 % |
| a-5 Chargement | bureau-1280 | 64 | 12 | 1 + 49 | 6.75 % | 0.09 % · 0.14 % · 0 % |
| a-6 Rien à suivre (sous « Tout » seulement) | telephone | 33 | 9 | 8 + 11 | 9.13 % | 0.01 % · 0.43 % |
| a-6 Rien à suivre (sous « Tout » seulement) | bureau-1440 | 77 | 10 | 3 + 10 | 1.46 % | 0.09 % · 0.14 % · 0 % |
| a-6 Rien à suivre (sous « Tout » seulement) | bureau-1280 | 77 | 10 | 3 + 10 | 1.59 % | 0.09 % · 0.14 % · 0 % |
| a-7 Erreur de lecture | telephone | 30 | 4 | 13 + 13 | 7.01 % | 0.01 % · 0.43 % |
| a-7 Erreur de lecture | bureau-1440 | 63 | 14 | 4 + 13 | 1.16 % | 0.27 % · 0.25 % · 0 % |
| a-7 Erreur de lecture | bureau-1280 | 63 | 14 | 4 + 13 | 1.26 % | 0.27 % · 0.25 % · 0 % |
| a-8 Niveau Lecture : réservé | telephone | 26 | 7 | 0 + 7 | 3.14 % | 0.01 % · 0.34 % |
| a-8 Niveau Lecture : réservé | bureau-1440 | 35 | 21 | 2 + 7 | 2.23 % | 4.69 % · 3.38 % · 0 % |
| a-8 Niveau Lecture : réservé | bureau-1280 | 35 | 21 | 2 + 7 | 2.51 % | 4.69 % · 3.38 % · 0 % |

**État semé** : les relevés a-0 à a-4 sont pris sous le verrou de semis. Le script `clo10/semer.php` ajoute :
- 6 notifications de fournisseur (`route_name=fidelite-f10`), dont la notification Wave non appariée `T_FID3042_8F2K` ;
- 3 paiements en échec (`notes=fidelite-f10`).

`clo10/annuler.php` est joué au retour, et le décompte est à 0 ligne après. La restitution échue n'a pas été posée : `lease_payments.period_start` est NOT NULL. D'où « Restitutions échues 0 », contre 1 dans la maquette.

**Défauts de page corrigés (clôture)** :
- `payments.tsx` : au téléphone, sous-titre et actions retirés. La fenêtre et l'heure passent sur la ligne « à jour ».
- `paiements/FileASuivre.tsx` :
  - la barre d'outils passe de `md:-mb-2` à `md:mb-3` : le choix « Fournisseur » chevauchait la table de 7,2 px, il en est à 10,8 px ;
  - la ligne « à jour » du téléphone passe de `-mb-3` à `mb-2` : les tuiles la chevauchaient, la maquette laisse 8 px.
- Fiche : zone de tête ramenée à 36 px de haut, le titre seul. Le sous-titre porte la fenêtre (« 7 » ou « 30 derniers jours »), donnée.

**Écarts acceptés, par catégorie** :
1. Donnée : les agences, montants et retards (« 29 j » contre « 18 j »), et l'heure. « Restitutions échues » vaut 0 (ci-dessus).
2. Brique partagée :
   - `ui/Dialog` : le voile, d'où des zones à 97–98 % sur a-4 ;
   - `ui/Select` : rembourrage ;
   - `EmptyState` : titre 14,4 contre 16 ;
   - `EtatDeLecture` : icône `cloud-off` au lieu de `circle-alert` ;
   - `ui/ligne-de-liste` au téléphone : montant centré, en tête dans la maquette ;
   - le réservé (4,69 et 3,38 %) est accepté par TCK-3037.
3. Encre opaque : aucune neuve.
4. Choix assumé : aucun neuf.
5. Appariement : le h1 « Paiements » est apparié à une entrée de colonne (largeur −578).

**Coque (signalé)** : le `py-6` du `main` au téléphone met le contenu 12 px plus bas que la maquette (a-0 téléphone à 11,3 %).

**États non reproductibles tels quels** :
- a-5 Chargement : les données arrivent avant le relevé.
- a-1, a-3 et a-4 au téléphone : la maquette montre la file. Ils sont relevés sur la file, sans perturbateur.

**Verdict** :
- AC-F5 est coché : neuf écrans sur trois appareils.
- AC-F4 reste ouvert : a-4 à cause du voile de `ui/Dialog`. Toutes les autres zones sont ≤ 0,43 %, réservé mis à part.
- AC-F2 et AC-F3 restent ouverts : écarts de brique signalés et restitution échue non semée.

#### Coque et briques (clôture du 2026-12-04, ADR-0142 amendement)

Voile de `ui/Dialog` en jetons (cf. TCK-3036) et `main` du téléphone en `py-4`. Re-relevé a-1 · 1440 (dialogue « fournisseur ») : rail 0,09 %, colonne 0,14 %, titre 0 %. Le `py-6` signalé est corrigé (`SuperAdminShell`). AC-F4 : le motif « voile » est levé ; a-4 reste à re-relever pour cocher (non refait ici).
Rapports : `takussan-web/.fidelite/TCK-3042/coque2/`.

**Après la passe des briques (2026-12-04)** — écran 0 re-relevé et comparé à la clôture : a-0 · bureau-1440 : 28 → 15 écarts, 5,21 → 5,35 % ; a-0 · telephone : 17 → 17 écarts, 11,3 → 10,01 % (trait des icônes, marges de `Button` et de la rangée d'onglets résorbés). **Tous les écrans re-relevés** sur les trois appareils (a-0 à a-4 sous le verrou de semis, `clo10/semer.php` puis `clo10/annuler.php` : 7 notifications, 7 reversements, 3 paiements posés puis retirés ; la restitution échue de a-2 n'a pas pu être semée, `lease_payments.period_start` désormais obligatoire), rapports `takussan-web/.fidelite/BRIQUES2/re/TCK-3042/` : **a-4 (« Rejouer ») passe de 98 / 98,64 / 96,94 % à rail 0,09 %, colonne 0,07 %, tête 0 %** à 1440 et à 1280 ; toutes les autres zones sont ≤ 0,43 %, sauf a-8 (réservé, rail 4,69 %, colonne 3,38 %), écart accepté par la décision écrite dans TCK-3037. **AC-F4 coché.** AC-F2 et AC-F3 restent ouverts (bloc « Ce que Wave a annoncé » de a-4, contenu de page). Restent de brique, non traités : `DropdownMenu` et panneau droit (non touchés : aucun relevé `/app` ne les ouvre), `ui/Dialog` (position du dialogue, catégorie 2, cf. TCK-3044 a-5).

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (f10-paiements a-0) rail 0,09 %, colonne 0,14 %, titre de page (le sous-titre porte la fenêtre, « 7 » ou « 30 derniers jours » : donnée, hors zone) 0,0 % ; téléphone (f10-paiements a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,43 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3042-*`. Le rail à 4,69 % et la colonne à 3,38 % de l'écran a-8 (niveau lecteur) viennent d'une page réservée sans entrée allumée : comportement accepté par TCK-3037, et non un écart de la coque.
