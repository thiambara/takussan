---
id: TCK-3046
title: "Abonnements : deux onglets — les abonnements des agences (qui paie, essais, impayés) et les plans en table lisible ; un plan s'édite dans un panneau qui dit l'impact, puis confirmation avant / après et second facteur"
status: todo
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-03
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
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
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

