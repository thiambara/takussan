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
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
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

### Fidélité (clôture finale du 2026-12-04)

**Méthode.** Relevés en série (`releve --attente 2500`, front `localhost:3001`), puis `compare` ; arbre final (coque gelée, commits 8bf4b357e et e8248a772, ADR-0142). Au téléphone, les références des écrans d'état dessinent la liste en lecture : ils sont relevés sur la liste (route nue), pas sur un état que le téléphone n'a pas. Les états « chargement » sont relevés au bureau avec un perturbateur qui suspend la lecture de la liste (`fetch` qui ne rend jamais) puis navigue dans la page. Personas : chaque référence téléphone porte la barre de son propre persona (lecteur sur les écrans réservés, support sur les siens) — aucune `persona_par_appareil` n'est nécessaire. Semis sous `verrous/semis` (`clo3a/semer.php` : 7 reversements, 6 notifications + 1 non appariée, 3 paiements en échec, 1 restitution échue, 2 places d'annuaire), `clo3a/annuler.php` joué au retour : **reste 0**. Passes précédentes : voir l'historique git.

Rapports, côte-à-côte et rideaux : `takussan-web/.fidelite/TCK-3042/clo3/` (`a-<écran>-<appareil>/`).

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels | Zones |
|---|---|---|---|---|---|---|
| a-0 À suivre (tout, 30 jours) | telephone | 33 | 17 | 0 + 5 | 9,77 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-0 À suivre (tout, 30 jours) | bureau-1440 | 124 | 17 | 21 + 3 | 5,16 % | rail 0,09 % · colonne 0,07 % · titre de page 0 % |
| a-0 À suivre (tout, 30 jours) | bureau-1280 | 124 | 17 | 21 + 3 | 4,96 % | rail 0,09 % · colonne 0,07 % · titre de page 0 % |
| a-1 Liste « Fournisseur » ouverte | telephone | 33 | 17 | 0 + 5 | 9,77 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-1 Liste « Fournisseur » ouverte | bureau-1440 | 123 | 22 | 21 + 5 | 6,28 % | rail 0,09 % · colonne 0,07 % · titre de page 0 % |
| a-1 Liste « Fournisseur » ouverte | bureau-1280 | 123 | 22 | 21 + 5 | 6,22 % | rail 0,09 % · colonne 0,07 % · titre de page 0 % |
| a-2 Filtre « Restitutions échues » | telephone | 33 | 17 | 0 + 5 | 9,77 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-2 Filtre « Restitutions échues » | bureau-1440 | 89 | 12 | 2 + 4 | 0,8 % | rail 0,09 % · colonne 0,07 % · titre de page 0 % |
| a-2 Filtre « Restitutions échues » | bureau-1280 | 89 | 12 | 2 + 4 | 0,84 % | rail 0,09 % · colonne 0,07 % · titre de page 0 % |
| a-3 Notifications des fournisseurs (au téléphone : la file) | telephone | 33 | 17 | 0 + 5 | 9,77 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-3 Notifications des fournisseurs (au téléphone : la file) | bureau-1440 | 65 | 44 | 14 + 8 | 4,75 % | rail 0,09 % · colonne 0,07 % · titre de page 0 % |
| a-3 Notifications des fournisseurs (au téléphone : la file) | bureau-1280 | 65 | 44 | 14 + 8 | 5,04 % | rail 0,09 % · colonne 0,07 % · titre de page 0 % |
| a-4 Rejouer une notification non appariée | telephone | 33 | 17 | 0 + 5 | 9,77 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-4 Rejouer une notification non appariée | bureau-1440 | 65 | 36 | 28 + 11 | 19,7 % | rail 0,09 % · colonne 0,07 % · titre de page 0 % |
| a-4 Rejouer une notification non appariée | bureau-1280 | 65 | 36 | 28 + 11 | 21,62 % | rail 0,09 % · colonne 0,07 % · titre de page 0 % |
| a-5 Chargement | telephone | 33 | 17 | 0 + 5 | 9,77 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-5 Chargement | bureau-1440 | 64 | 12 | 1 + 15 | 7,6 % | rail 0,09 % · colonne 0,14 % · titre de page 0 % |
| a-5 Chargement | bureau-1280 | 64 | 12 | 1 + 15 | 7,36 % | rail 0,09 % · colonne 0,14 % · titre de page 0 % |
| a-6 Rien à suivre (sous « Tout » seulement) | telephone | 33 | 17 | 0 + 5 | 9,77 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-6 Rien à suivre (sous « Tout » seulement) | bureau-1440 | 77 | 10 | 3 + 10 | 1,46 % | rail 0,09 % · colonne 0,14 % · titre de page 0 % |
| a-6 Rien à suivre (sous « Tout » seulement) | bureau-1280 | 77 | 10 | 3 + 10 | 1,59 % | rail 0,09 % · colonne 0,14 % · titre de page 0 % |
| a-7 Erreur de lecture | telephone | 33 | 17 | 0 + 5 | 9,77 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-7 Erreur de lecture | bureau-1440 | 63 | 16 | 3 + 13 | 1,72 % | rail 0,27 % · colonne 0,25 % · titre de page 0 % |
| a-7 Erreur de lecture | bureau-1280 | 63 | 16 | 3 + 13 | 1,87 % | rail 0,27 % · colonne 0,25 % · titre de page 0 % |
| a-8 Niveau Lecture : réservé | telephone | 22 | 11 | 0 + 7 | 5,73 % | en-tête du téléphone 0,01 % · barre d'onglets 0,34 % |
| a-8 Niveau Lecture : réservé | bureau-1440 | 35 | 21 | 2 + 7 | 2,23 % | rail 4,69 % · colonne 3,38 % · titre de page 0 % |
| a-8 Niveau Lecture : réservé | bureau-1280 | 35 | 21 | 2 + 7 | 2,51 % | rail 4,69 % · colonne 3,38 % · titre de page 0 % |

**Défauts de page corrigés** : aucun neuf dans les fichiers de Paiements. La restitution échue est désormais semée (`period_start`/`period_end` remplis) : a-2 relevé avec « Restitutions échues 1 ».

**États reproduits** : a-4 au bureau sous semis (notification Wave non appariée, `p-rejouer.js`) ; a-5 chargement par `ch-paiements.js` (lecture `/api/super-admin/payments` suspendue, puis l'onglet « À suivre ») ; a-6 « Rien à suivre » par `?jours=7` (aucune ligne sur 7 jours en base de dev) ; a-7 par `--bloquer`.

**Écarts acceptés, par catégorie** :
1. Donnée : agences, biens, montants, retards et heure ; cellules « Loyer », « Réservation », « Wave », « Orange Money », « Sans fournisseur » de la maquette absentes du produit (a-0, a-1, a-3 : la base de dev ne porte pas ces lignes) ; « Traitée » et « Non appariée » de a-3 (statuts des notifications semées).
2. Brique partagée : `ui/Dialog` centré, placé haut dans la maquette (résolu, lot fidélité 5 : 64 px du haut ; a-4 : 19,7 / 21,6 % au total, zones 0,09 · 0,07 · 0 %) ; `ui/Select` (liste « Fournisseur » sans coche, a-1 ; marge du déclencheur de fenêtre « 30 derniers jours » 7,2 px) ; « Rejouer… » (`ui/Button` ghost : 13 contre 12 px, a-3) ; `EmptyState` (résolu, lot fidélité 5), `EtatDeLecture`, `StatusBadge` (« échec », gap 0 contre 3,6) ; `ui/ligne-de-liste` au téléphone ; page réservée (rail 4,69 %, colonne 3,38 %) acceptée par TCK-3037. Coque gelée : au téléphone, 16 px sous la barre contre 12 (+4 px sur tout ce qui suit : tuiles, chevrons des lignes), marge décidée par le gel.
3. Encre opaque (TCK-658) : 171 nœuds à `rgba(…,0,7–0,8)` dans la maquette contre `rgb(76,70,65)`, sur 25 relevés.
4. Choix assumé (Livraison) : « Tout » = en retard + en échec ; filtre Canal replié ; détails « Wave · » des chiffres absents de l'API ; la barre de filtres (« Tous », « Tout ce qui est à suivre ») reste visible en chargement, erreur et vide (a-5 à a-7), où la maquette la retire ; pied « Total » rendu sur les écrans où la maquette n'en dessine pas.
5. Appariement de l'outil : le h1 « Paiements » apparié à une entrée de colonne (largeur) ; « 7 derniers jours » / « 30 derniers jours » apparié au déclencheur de fenêtre.

**AC-F3 (absents)** : « Aller au contenu principal » et « Service dégradé » (coque), rôles « pied total », « table à suivre » et « chiffre-filtre » absents d'une maquette d'état (vide, chargement, erreur, réservé) : motifs ci-dessus ; aucun absent sans motif.

**Coque et briques non décidées par le gel** : `ui/Dialog` (position, catégorie 2, cf. TCK-3044 a-5).

**Critères** : AC-F2 coché (chaque écart du tableau a sa ligne de catégorie), AC-F3 coché, AC-F4 reste coché (zones ≤ 0,45 %, réservé à part).
