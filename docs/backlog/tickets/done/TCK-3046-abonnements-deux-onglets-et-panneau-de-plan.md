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
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, panneau ouvert, la table des plans garde Plan, Prix, Commission, Agences sans défilement horizontal ; à 360, 1024 et 768, `scrollWidth − innerWidth = 0`. — Mesuré le 2026-12-04 : `/super-admin/plans?onglet=plans`, panneau ouvert à 1280 : table de 462 px, Plan 164 · Prix par mois 118 · Commission 100 · Agences 80, débord de boîte 0 ; `scrollWidth − innerWidth = 0` à 360, 768 et 1024 (panneau ouvert) et sur l'onglet des abonnements (table de 860 px qui défile dans sa boîte à 768 et 1024).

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

### Fidélité (clôture finale du 2026-12-04)

**Méthode.** Relevés en série (`releve --attente 2500`, front `localhost:3001`), puis `compare` ; arbre final (coque gelée, commits 8bf4b357e et e8248a772, ADR-0142). Au téléphone, les références des écrans d'état dessinent la liste en lecture : ils sont relevés sur la liste (route nue), pas sur un état que le téléphone n'a pas. Les états « chargement » sont relevés au bureau avec un perturbateur qui suspend la lecture de la liste (`fetch` qui ne rend jamais) puis navigue dans la page. Personas : chaque référence téléphone porte la barre de son propre persona (lecteur sur les écrans réservés, support sur les siens) — aucune `persona_par_appareil` n'est nécessaire. Semis sous `verrous/semis` (`clo3a/semer.php` : 7 reversements, 6 notifications + 1 non appariée, 3 paiements en échec, 1 restitution échue, 2 places d'annuaire), `clo3a/annuler.php` joué au retour : **reste 0**. Passes précédentes : voir l'historique git.

Rapports, côte-à-côte et rideaux : `takussan-web/.fidelite/TCK-3046/clo3/` (`a-<écran>-<appareil>/`).

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels | Zones |
|---|---|---|---|---|---|---|
| a-0 Abonnements des agences | telephone | 32 | 15 | 5 + 8 | 8,15 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-0 Abonnements des agences | bureau-1440 | 73 | 30 | 19 + 10 | 3,91 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-0 Abonnements des agences | bureau-1280 | 73 | 30 | 19 + 10 | 4,18 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-1 Plans | telephone | 32 | 8 | 1 + 6 | 4,19 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-1 Plans | bureau-1440 | 80 | 19 | 18 + 7 | 1,83 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-1 Plans | bureau-1280 | 80 | 19 | 18 + 7 | 1,93 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-2 Panneau du plan Standard (commission 3 → 4 %) | telephone | 32 | 8 | 1 + 6 | 4,19 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-2 Panneau du plan Standard (commission 3 → 4 %) | bureau-1440 | 72 | 68 | 38 + 11 | 5,89 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-2 Panneau du plan Standard (commission 3 → 4 %) | bureau-1280 | 72 | 68 | 38 + 11 | 6,53 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-3 Confirmation avant / après | telephone | 32 | 8 | 1 + 6 | 4,19 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-3 Confirmation avant / après | bureau-1440 | 69 | 32 | 34 + 25 | 10,41 % | rail 0,09 % · colonne 0,02 % · tête de page 0,07 % |
| a-3 Confirmation avant / après | bureau-1280 | 69 | 32 | 34 + 25 | 11,47 % | rail 0,09 % · colonne 0,02 % · tête de page 0,07 % |
| a-5 Aucun plan | telephone | 32 | 7 | 2 + 8 | 4,14 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-5 Aucun plan | bureau-1440 | 64 | 22 | 1 + 6 | 1,17 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-5 Aucun plan | bureau-1280 | 64 | 22 | 1 + 6 | 1,26 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-6 Chargement | telephone | 32 | 15 | 5 + 8 | 8,15 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-6 Chargement | bureau-1440 | 71 | 9 | 1 + 14 | 7,66 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-6 Chargement | bureau-1280 | 71 | 9 | 1 + 14 | 7,36 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-7 Erreur de lecture | telephone | 32 | 15 | 5 + 8 | 8,15 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-7 Erreur de lecture | bureau-1440 | 67 | 16 | 3 + 15 | 1,52 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-7 Erreur de lecture | bureau-1280 | 67 | 16 | 3 + 15 | 1,66 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-8 Niveau Lecture : réservé | telephone | 22 | 11 | 0 + 8 | 5,78 % | en-tête du téléphone 0,01 % · barre d'onglets 0,34 % |
| a-8 Niveau Lecture : réservé | bureau-1440 | 35 | 21 | 2 + 8 | 2,24 % | rail 4,69 % · colonne 3,38 % · tête de page 0 % |
| a-8 Niveau Lecture : réservé | bureau-1280 | 35 | 21 | 2 + 8 | 2,51 % | rail 4,69 % · colonne 3,38 % · tête de page 0 % |

**Défauts de page corrigés** :
- `abonnements/PanneauDuPlan.tsx` : la typographie interne rejoint la maquette — titre `text-action` (16 → 15 px), en-tête `py-3.5 pl-5 pr-3`, corps et pied `px-5`, croix `size-5` à l'encre pleine, libellés des choix d'essai en 500, « Supprimer le plan » désactivé en `text-muted-foreground`. Le reste ouvert des clôtures précédentes est fermé.
- `abonnements/Abonnements.tsx` + `AbonnementsDesAgences.tsx` : l'onglet « Abonnements des agences » porte son compte (`meta.total`) comme dans la maquette (« 7 »), y compris sur l'onglet Plans. **Changement de comportement** : sur l'onglet Plans, la page lit désormais une fois `GET /api/admin/subscriptions` (même clé de requête que la table, `requeteDesAbonnements`) ; `abonnements.test.tsx` attendait zéro lecture, il en attend une — à refuser si ce coût n'est pas voulu.
- Fiche : rôle « table des abonnements » `min` 200 → 120 (appariement juste) ; zone de tête `w` 560 → 500, motif écrit dans la fiche (la tête finit avant x 620 ; à 1280 la maquette pose le panneau du plan en feuille dès x 817).

**États reproduits** : a-2 et a-3 au bureau par `a-commission.js` / `a-enregistrer.js` ; a-5 « Aucun plan » par `--fixtures plans-vide.json` (réponse de `/api/super-admin/plans` vidée, rien n'est supprimé) ; a-6 chargement par `ch-plans.js` (lecture suspendue, puis le filtre « Impayés ») ; a-7 par `--bloquer`. Au téléphone, a-1 à a-3 sur la liste des plans, a-0, a-6, a-7 sur la liste des agences.

**Écarts acceptés, par catégorie** :
1. Donnée : agences, montants, nombre d'abonnements (4 contre 7–8) et de plans (2 contre 3) ; hauteur de la table.
2. Brique partagée : `ui/Dialog` (a-3 ; position résolu, lot fidélité 5), `ui/Select` et `ui/Input` (tailles), `DataTable` (anneau et ombre au lieu d'une bordure), `EmptyState` (largeur de la description, a-5 ; résolu, lot fidélité 5), `ui/ligne-de-liste` au téléphone, page réservée (TCK-3037).
3. Encre opaque (TCK-658).
4. Choix assumé (Livraison) : recherche et tuiles Actives · Essais · Impayés (aussi au téléphone), d'où la table 43 px plus bas ; pilule « Actif » Oui/Non ; panneau du plan à côté de la table (à 1280, feuille pleine hauteur dans la maquette) ; pas de « Revenu par mois » ni de pied total.
5. Appariement de l'outil : aucun après la correction du rôle.

**AC-F3 (absents)** : motifs ci-dessus (rôles absents d'une maquette d'état, coque) ; aucun absent sans motif.

**Critères** : AC-F2 coché, AC-F3 coché, **AC-F4 coché** (toutes les zones ≤ 0,45 %, réservé à part ; a-2 à 1280 : 3,2 → 0 % après la zone ramenée à la tête).
