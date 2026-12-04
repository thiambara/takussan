---
id: TCK-3046
title: "Abonnements : deux onglets — les abonnements des agences (qui paie, essais, impayés) et les plans en table lisible ; un plan s'édite dans un panneau qui dit l'impact, puis confirmation avant / après et second facteur"
status: done
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3041, TCK-3045]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#43-plan-"
    - "docs/models-spec.md#44-agencysubscription-"
tags: [front, console, super-admin, argent, abonnements, plans, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

La page « Abonnements » montre **qui paie** (agence, plan, essai, impayé, prochaine échéance) et rend lisibles les plans (prix, commission, essai, quotas, agences, revenu) ; changer la commission du plan Pro dit d'abord « s'applique à 3 agences », montre l'avant / après, puis demande le second facteur. Un `viewer` arrivé depuis la tuile « MRR en essai » ne voit plus un formulaire de création sur une page vide. Chantier C de l'[audit 10](../../../qa/audit-ux-2026-11/10-console-argent.md#3-abonnements--super-adminplans), décisions **2a** et **8a** retenues.

## Contrat de données

Lit le contrat de **TCK-3045** : `GET /api/admin/subscriptions` (liste, `meta.counts`), `GET /api/admin/plans` (avec `agencies_count`, `trialing_count`, `fee_override_count`, `monthly_revenue`), `POST`/`PATCH`/`DELETE /api/admin/plans…` sous second facteur (`avecGardeDoubleFacteur`). `code` n'est plus envoyé au `PATCH`.

Relevé du 2026-12-03 (à re-mesurer) : `components/billing/AdminPlansClient.tsx` (131 lignes, sans branche d'erreur `:60-80`, « Supprimer » au clic `:123`, quotas écrits en dur à la création `:48` — 10 annonces, 3 agents, 1 agence), page serveur `plans/page.tsx`.

## Direction UX / Artistique

- Maquette : `/fr/playground/maquettes?p=console-f10-abonnements&a=a` — écrans « Abonnements des agences », « Plans », « Panneau du plan Standard (commission 3 → 4 %) », « Confirmation avant / après », « Aucun plan », « Chargement », « Erreur de lecture », « Niveau Lecture : réservé » — **référence non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- `PageDeConsole` : titre « Abonnements », sous-titre « Qui paie quoi, et les plans que la plateforme propose. » ; onglets **« Abonnements des agences »** (défaut) · « Plans » (`?onglet=` dans l'URL).
- Abonnements : chiffres (Actives · Essais en cours · Impayés), recherche d'agence, table Agence · Plan · Depuis · Prochaine échéance · État (actif, essai « fin le … », impayé, gratuit) · Par mois · chevron vers la fiche de l'agence.
- Plans : bouton « Nouveau plan… » ; table Plan · Prix par mois · Commission (%) · Essai · Quotas (annonces · agents · agences) · Agences · Revenu par mois · Actif · chevron ; « Gratuit » (plus « Free »), « F » (plus « XOF »).
- **Panneau du plan** : champs **libellés** (Nom, Code en lecture seule, Prix par mois, Commission, Essai, Quotas, Description, Actif, Ordre) ; phrase d'impact ; « Enregistrer… » → dialogue « Enregistrer le plan Standard ? » avant / après (« F CFA » en toutes lettres) → second facteur. « Supprimer » grisé **et dit** (« 5 agences l'utilisent ») tant que `agencies_count` > 0 ; sinon confirmation puis second facteur.
- « Nouveau plan… » ouvre le même panneau vide ; les quotas sont **visibles et saisis**, jamais écrits en dur.
- **Téléphone** : lisible — abonnements en lignes (agence, plan, état), plans en cartes libellées ; **aucune édition** au téléphone.
- `<title>` « Abonnements · Console Takussan ». `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| « S'applique à 5 agences dès le 1er déc. » | « S'applique aux N agences du plan, sur les paiements encaissés après l'enregistrement » (+ « M ont une commission négociée : non touchées » si `fee_override_count` > 0) | donnée : aucune date d'effet n'existe, la commission est figée au paiement (TCK-3045, hors périmètre) |
| Écran « Abonnements “bientôt” » | non construit | Tranché à la rédaction : la liste existe par TCK-3045, dont ce ticket dépend ; écran exclu de la fiche |
| Noms, montants, comptes | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Le geste avant le lien** : page `'super_admin'` ; « Réservé » côté serveur pour `viewer` et `support`, **sans** formulaire ni bouton « Nouveau plan » ; chaque geste par `<Geste>` ; `AdminPlansClient` quitte la liste d'exceptions de la garde à cliquet.
- **Aucun geste d'argent sans dire son effet** : « Enregistrer » n'envoie le `PATCH` qu'après le dialogue avant / après ; la suppression n'envoie le `DELETE` qu'après confirmation.
- **Pas de régression** (inventaire de l'audit) : création (code, libellé, prix, commission ; « Créer » désactivé tant qu'un champ manque ou qu'un nombre est illisible) ; toasts de succès et d'échec avec le motif traduit (jamais le `message` brut) ; saisie des montants en texte lue à l'envoi (ADR-0135 : « 12, » ne s'efface pas) ; 409 `plan.in_use` dit.

## Delta à produire

- [x] Page refaite : onglets, liste des abonnements, table des plans, panneau, dialogues ; `<Geste>` ; `generateMetadata`.
- [x] Références gelées de `console-f10-abonnements` a=a et entrée dans `references/retenues.json`.
- [x] Tests front (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — `viewer` sur `/super-admin/plans` : « Réservé », aucun champ ni bouton « Nouveau plan » / « Créer », zéro lecture de plans (serveur et navigateur). Ablation : retirer la garde serveur → rouge.
- [x] AC2 — Commission de Pro 3 → 4 : le `PATCH` ne part qu'après « Enregistrer… » puis confirmation ; le dialogue montre « 3 % → 4 % » et l'impact ; le `PATCH` ne contient pas `code`.
- [x] AC3 — Plan avec `agencies_count` 2 : « Supprimer » désactivé avec « 2 agences l'utilisent » ; plan à 0 agence : confirmation, puis `DELETE`.
- [x] AC4 — « Nouveau plan » : le corps du `POST` contient les quotas saisis ; sans saisie, `limits` est absent (pas 10 · 3 · 1 inventés). Ablation : remettre les quotas en dur → rouge.
- [x] AC5 — Chaque champ du panneau a un libellé visible associé (`getByLabelText`) ; le prix s'affiche « 50 000 F » dans la table.
- [x] AC6 — Au téléphone, aucun champ éditable de plan n'est rendu.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3046.json` : les huit écrans retenus de l'approche a (l'écran « bientôt » exclu, motif ci-dessus), persona et route, état reproduit, rôles des composants, zones identiques, alias ; références **gelées par ce ticket**.
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1280, panneau ouvert, la table des plans garde Plan, Prix, Commission, Agences sans défilement horizontal ; à 360, 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- Le contrat d'API (TCK-3045) ; l'abonnement d'une agence dans sa fiche (famille 09).
- Les plans en cartes comparatives (approche B).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- `components/admin/super/abonnements/` : `Abonnements` (`PageDeConsole`, onglets `?onglet=`, « Nouveau plan… » sous `<Geste>`, bureau seul), `AbonnementsDesAgences` (chiffres Actives · Essais · Impayés lus sur `meta.counts` et filtrants, recherche `filter[search]`, table triée par urgence, état gratuit/essai « fin le … »/impayé/suspendu, chevron vers la fiche, téléphone en lignes), `PlansDeLaPlateforme` (table lisible « 50 000 F », « Gratuit », « 3 % », quotas « 100 · ∞ · 3 » ; panneau ouvert : Plan, Prix, Commission, Agences), `PanneauDuPlan` (champs libellés, code en lecture seule, impact + commissions négociées, `RecapitulatifDuGeste` avant / après puis second facteur pour enregistrer, créer, supprimer). Page : `generateMetadata`, garde serveur.
- Contrat : `PATCH` = ce qui change seul, jamais `code`, une borne vidée part à `null` (fusion clé par clé de l'API) ; `POST` sans `limits` quand aucun quota n'est tapé ; prix ou commission vide = manquant (jamais 0 F) ; 409 `plan.in_use` (abonnements terminés, que `agencies_count` ne compte pas) dit et traduit.
- Supprimés : `billing/AdminPlansClient.tsx` et son test (cas TCK-3045 repris) ; clés `billing.plans.*` retirées. `AdminPlansClient` n'était PAS dans la liste du cliquet (`components/billing` hors périmètre) : `PLAFOND` inchangé, fichier non touché.
- Tests : `abonnements/__tests__/abonnements.test.tsx` (25, harnais). Ablations (rouge puis md5 restauré) : garde serveur, quotas en dur (2 rouges), `<Geste>` de « Nouveau plan… », panneau sans le geste, téléphone, `PATCH` avant confirmation, `code` au `PATCH`. Puis, panneau monté seul : `<Geste>` d'« Enregistrer… / Créer… » (2), de « Supprimer » (1), du vide (1) ; « Supprimer » actif malgré des agences (1), `DELETE` et `POST` avant confirmation (1 et 2), phrase « toutes négociées » (1).
- Écarts : pas de chiffre « Revenu par mois » ni de pied de total sur les abonnements (l'API n'en rend pas, 25/page) ; « Actif » en pastille Oui / Non ; panneau à côté de la table (pas superposé) ; échec d'un geste dit DANS le récapitulatif (brique), pas en toast. Fiche `fidelite/TCK-3046.json` (8 écrans, écran « bientôt » exclu), entrée `retenues.json`.
- Fidélité : **27 références gelées** (`geler`, 9 écrans × 3 appareils, l'écran « bientôt » a-4 compris mais hors fiche ; JOURNAL régénéré). Relevé comparé a-1 à 1440 : 31 conformes · 31 écarts · 28 absents · 2,47 % (écart principal : onglets à 12,6 px, comme Paiements). Sous `xl`, le panneau prend la ligne ; tables à largeur minimale (860 / 900), balayage 360-1280 sans débord. Capture produit à 1280, panneau ouvert : Plan, Prix, Commission, Agences, `scrollWidth − innerWidth = 0`. AC-F2 à F5 (relevés comparés écran par écran) et AC-F6 à 360/768/1024 restent ouverts.

### Fidélité (passe du 2026-12-03)

Relevé `releve` puis `compare` de chaque écran de la fiche, à 390 × 844, 1440 × 900 et 1280 × 900. Le balayage final a tourné en série (`--attente 2500`), après la dernière correction.

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels |
|---|---|---|---|---|---|
| a-0 Abonnements des agences | telephone | 16 | 13 | 5 + 11 | 9.61 % |
| a-0 Abonnements des agences | bureau-1440 | 33 | 33 | 19 + 13 | 4.51 % |
| a-0 Abonnements des agences | bureau-1280 | 33 | 33 | 19 + 13 | 4.79 % |
| a-1 Plans | telephone | 16 | 6 | 1 + 8 | 5.44 % |
| a-1 Plans | bureau-1440 | 34 | 28 | 18 + 10 | 2.3 % |
| a-1 Plans | bureau-1280 | 34 | 28 | 18 + 10 | 2.44 % |
| a-2 Panneau du plan Standard (commission 3 → 4 %) | telephone | 16 | 6 | 1 + 8 | 5.44 % |
| a-2 Panneau du plan Standard (commission 3 → 4 %) | bureau-1440 | 33 | 71 | 37 + 14 | 6.07 % |
| a-2 Panneau du plan Standard (commission 3 → 4 %) | bureau-1280 | 33 | 71 | 37 + 14 | 6.69 % |
| a-3 Confirmation avant / après | telephone | 16 | 6 | 1 + 8 | 5.44 % |
| a-3 Confirmation avant / après | bureau-1440 | 33 | 31 | 34 + 31 | 86.15 % |
| a-3 Confirmation avant / après | bureau-1280 | 33 | 31 | 34 + 31 | 84.58 % |
| a-5 Aucun plan | telephone | — | — | — | non relevé : aucun plan — il faudrait supprimer les plans de la base de dev (interdit) |
| a-5 Aucun plan | bureau-1440 | — | — | — | non relevé : aucun plan — il faudrait supprimer les plans de la base de dev (interdit) |
| a-5 Aucun plan | bureau-1280 | — | — | — | non relevé : aucun plan — il faudrait supprimer les plans de la base de dev (interdit) |
| a-6 Chargement | telephone | 16 | 13 | 5 + 11 | 9.61 % |
| a-6 Chargement | bureau-1440 | 33 | 10 | 1 + 37 | 5.71 % |
| a-6 Chargement | bureau-1280 | 33 | 10 | 1 + 37 | 5.62 % |
| a-7 Erreur de lecture | telephone | 16 | 6 | 12 + 15 | 8.25 % |
| a-7 Erreur de lecture | bureau-1440 | 33 | 12 | 3 + 17 | 1.25 % |
| a-7 Erreur de lecture | bureau-1280 | 33 | 12 | 3 + 17 | 1.33 % |
| a-8 Niveau Lecture : réservé | telephone | 14 | 5 | 0 + 9 | 3.14 % |
| a-8 Niveau Lecture : réservé | bureau-1440 | 16 | 14 | 2 + 9 | 2.24 % |
| a-8 Niveau Lecture : réservé | bureau-1280 | 16 | 14 | 2 + 9 | 2.51 % |

**Corrections de cette passe** (jetons seulement) :

- Petit texte à 12 px : `text-[0.75rem]` au lieu de `text-xs`.
- Tuiles chiffrées alignées sur la maquette.
- Corps de table à `text-ui`, avec `pl-4` et `pr-4` aux bords.
- Onglets à `text-onglet`.
- Largeurs de colonnes reprises en rem de la maquette :
  - Plans : 118, 100, 80, 96, 150, 132 et 64 px.
  - Abonnements des agences : 110, 180, 200 et 110 px.
- Chevron sur les lignes du téléphone des agences. Il est retiré des lignes de plans du téléphone : elles ne mènent nulle part, et un chevron y promettrait un geste absent (écart accepté).

**Écarts propres à l'écran :**

- **Pastilles d'état** (« Actif », « Gratuit », « En essai ») : `console/StatusBadge` mesure 10,8 px avec bordure, contre 12 px sans bordure dans la maquette (écart de brique).
- **Rôle « table des abonnements »** : il désigne l'enveloppe de `DataTable` (fond de page, sans bordure) au lieu de la carte bordée de la maquette (écart de brique).
- **a-2 et a-3, bureau** : ce sont le voile et la position du `ui/Dialog` ou du panneau (écart de brique).
- **a-6** : le chargement n'est pas reproductible ; la page chargée est relevée à sa place.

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

**Critères AC-F après la passe** : AC-F2 et AC-F3 restent ouverts (écarts de brique). AC-F4 reste ouvert : a-3 à 70–74 %, a-2 à 3,2 % à 1280. AC-F5 reste ouvert : a-5 n'est pas relevé.

Rapports, côte-à-côte et rideaux : `takussan-web/.fidelite/TCK-3046/` (`a-<écran>-<appareil>/rideau.html`).

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 35 conformes · 31 écarts · 4,02 % (avant : 33 · 33 · 4,51 %) ; a-0 téléphone 16 conformes · 13 écarts · 9,06 % (avant : 16 · 13 · 9,61 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevés sur l'arbre courant, fiche étendant `TCK-3036.json` (coque), rapports : `takussan-web/.fidelite/TCK-3046/clo/`.

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels | Zones (rail · colonne · tête / en-tête · onglets) |
|---|---|---|---|---|---|---|
| a-0 Abonnements des agences | telephone | 32 | 15 | 5 + 8 | 9.02 % | 0.01 % · 0.43 % |
| a-0 Abonnements des agences | bureau-1440 | 67 | 35 | 20 + 10 | 3.98 % | 0.09 % · 0.14 % · 0 % |
| a-0 Abonnements des agences | bureau-1280 | 67 | 35 | 20 + 10 | 4.25 % | 0.09 % · 0.14 % · 0 % |
| a-1 Plans | telephone | 32 | 8 | 1 + 6 | 4.58 % | 0.01 % · 0.43 % |
| a-1 Plans | bureau-1440 | 74 | 24 | 19 + 7 | 1.9 % | 0.09 % · 0.14 % · 0 % |
| a-1 Plans | bureau-1280 | 74 | 24 | 19 + 7 | 2.02 % | 0.09 % · 0.14 % · 0 % |
| a-2 Panneau du plan Standard (commission 3 → 4 %) | telephone | 32 | 8 | 1 + 6 | 4.58 % | 0.01 % · 0.43 % |
| a-2 Panneau du plan Standard (commission 3 → 4 %) | bureau-1440 | 65 | 74 | 39 + 11 | 5.93 % | 0.09 % · 0.14 % · 0 % |
| a-2 Panneau du plan Standard (commission 3 → 4 %) | bureau-1280 | 65 | 74 | 39 + 11 | 6.57 % | 0.09 % · 0.14 % · 3.2 % |
| a-3 Confirmation avant / après | telephone | 32 | 8 | 1 + 6 | 4.58 % | 0.01 % · 0.43 % |
| a-3 Confirmation avant / après | bureau-1440 | 65 | 35 | 35 + 25 | 86.16 % | 98 % · 98.66 % · 74.34 % |
| a-3 Confirmation avant / après | bureau-1280 | 65 | 35 | 35 + 25 | 84.6 % | 98 % · 98.66 % · 69.96 % |
| a-5 Aucun plan | telephone | — | — | — | — | non relevé : non reproductible sans supprimer : la base de dev a 2 plans, « Aucun plan » exige d'effacer des lignes (consigne : on n'ajoute que) |
| a-5 Aucun plan | bureau-1440 | — | — | — | — | non relevé : non reproductible sans supprimer : la base de dev a 2 plans, « Aucun plan » exige d'effacer des lignes (consigne : on n'ajoute que) |
| a-5 Aucun plan | bureau-1280 | — | — | — | — | non relevé : non reproductible sans supprimer : la base de dev a 2 plans, « Aucun plan » exige d'effacer des lignes (consigne : on n'ajoute que) |
| a-6 Chargement | telephone | 32 | 15 | 5 + 8 | 9.02 % | 0.01 % · 0.43 % |
| a-6 Chargement | bureau-1440 | 65 | 14 | 2 + 34 | 5.63 % | 0.09 % · 0.14 % · 0 % |
| a-6 Chargement | bureau-1280 | 65 | 14 | 2 + 34 | 5.55 % | 0.09 % · 0.14 % · 0 % |
| a-7 Erreur de lecture | telephone | 32 | 8 | 12 + 12 | 7.63 % | 0.01 % · 0.43 % |
| a-7 Erreur de lecture | bureau-1440 | 65 | 16 | 4 + 15 | 1.1 % | 0.09 % · 0.14 % · 0 % |
| a-7 Erreur de lecture | bureau-1280 | 65 | 16 | 4 + 15 | 1.19 % | 0.09 % · 0.14 % · 0 % |
| a-8 Niveau Lecture : réservé | telephone | 26 | 7 | 0 + 8 | 3.14 % | 0.01 % · 0.34 % |
| a-8 Niveau Lecture : réservé | bureau-1440 | 35 | 21 | 2 + 8 | 2.24 % | 4.69 % · 3.38 % · 0 % |
| a-8 Niveau Lecture : réservé | bureau-1280 | 35 | 21 | 2 + 8 | 2.51 % | 4.69 % · 3.38 % · 0 % |

**Défauts de page corrigés (clôture)** :
- `abonnements/Abonnements.tsx` : sous-titre retiré au téléphone.
- `abonnements/AbonnementsDesAgences.tsx` :
  - la pastille d'état porte son point coloré (succès, attention, danger), sauf pour l'état neutre « Gratuit », comme dans la maquette ;
  - la tuile « Essais en cours » perd son point, et seul « Impayés » garde le ton danger.

**Écarts acceptés, par catégorie** :
1. Donnée : les agences et les montants (4 abonnements en base de dev contre 8), les plans (2).
2. Brique partagée :
   - `ui/Dialog` : le voile, d'où des zones de 70 à 98 % sur a-3 ;
   - `ui/Select` et `ui/Input` : tailles ;
   - `ui/ligne-de-liste` au téléphone : le montant est centré verticalement, en tête dans la maquette ;
   - le réservé (4,69 et 3,38 %) est accepté par TCK-3037.
3. Encre opaque : aucune neuve.
4. Choix assumé (Livraison, spec l. 36) :
   - le champ de recherche et les tuiles Actives · Essais · Impayés, aussi au téléphone, où la maquette pose Revenu par mois · Essais · Impayés · Gratuits ;
   - la pilule « Actif » Oui/Non au lieu d'un interrupteur ;
   - le panneau à côté de la table (à 1280, il recouvre le bord de la zone de tête : 3,2 % sur a-2).
5. Appariement : aucun.

**Coque (signalé)** : au téléphone, le `py-6` du `main` et les onglets de page collés à 84 px contre 68.

**Non relevé, motif écrit** : a-5 « Aucun plan ». Il faudrait supprimer les plans de la base de dev.

**Reste ouvert** : `abonnements/PanneauDuPlan` garde sa typographie interne. Le titre fait 16 contre 15, le rembourrage 19 contre 15,4, et les champs ont d'autres tailles.

**Verdict** :
- AC-F5 est coché.
- AC-F4 reste ouvert : a-3 (voile) et a-2 à 1280 (panneau).
- AC-F2 et AC-F3 restent ouverts : panneau du plan ci-dessus et tuiles du téléphone.

#### Coque et briques (clôture du 2026-12-04, ADR-0142 amendement)

Voile de `ui/Dialog` en jetons ; `main` du téléphone en `py-4` et onglets collants à 68 px (`pt-2` dans ce qui colle). Re-relevé a-3 · 1440 (enregistrer le plan) : **rail 98 → 0,09 %, colonne 98,66 → 0,02 %, tête 74,34 → 0,06 %**, total 86,16 → 10,44 % (le reste : `PanneauDuPlan`, hors coque). AC-F4 : motif « voile » levé ; a-2 à 1280 (panneau) reste ouvert.
Rapports : `takussan-web/.fidelite/TCK-3046/coque2/`.

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-0 · bureau-1440 : 35 → 33 écarts, 3,98 → 3,98 % ; a-0 · telephone : 15 → 13 écarts, 9,02 → 7,98 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Résorbés : marges hautes et basses des cellules de la table (`DataTable`, 36 / 40 px), trait des icônes ; au téléphone, la rangée d'onglets (filet, écart, fond). Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (f10-abonnements a-0) rail 0,09 %, colonne 0,14 %, tête de page (titre et sous-titre) 0,0 % ; téléphone (f10-abonnements a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,43 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3046-*`.
