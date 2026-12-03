---
id: TCK-3083
title: "Agences : une table de pilotage de 40 px (KYC et échéance, plan, biens, membres, revenu 30 j, activité, statut), jetons de file dans l'adresse, une seule action contextuelle par ligne — plus de « Vérifier » ni de « Dévérifier » (décision 1a)"
status: todo
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-03
depends_on: [TCK-3036, TCK-3037, TCK-3080]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#2-agency"
tags: [front, console, super-admin, comptes, agences, kyc, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le `super_admin` voit **d'un coup d'œil** quelle agence attend Takussan (KYC soumis, passage en cours, essai qui finit) et l'ouvre au bon endroit ; le `viewer` suit le parc (combien, lesquelles vérifiées, ce qu'elles pèsent) sans un seul bouton qu'il ne peut pas suivre. La liste n'invite plus au geste le plus grave : suspendre se fait dans la fiche ([audit 09](../../../qa/audit-ux-2026-11/09-console-comptes-et-agences.md#1-agences--super-adminagencies), chantier **A** ; décision **1a**).

## Contrat de données

Lit `GET /api/admin/agencies` enrichi par **TCK-3080** § 2 (`kyc`, `plan`, `pending_upgrade` au seul `super_admin`, `revenue_30d`, `city`, filtres `kyc`/`upgrade`/`plan`/`trial_ending`, tri `attention`, `meta.counts`) ; sparse fieldsets (`fields[agencies]=…`, `docs/spatie-query-builder.md`). Crée une agence par `POST /api/admin/agencies` (inchangé).

Relevé du 2026-12-03 (à re-mesurer) : `app/(super-admin)/super-admin/agencies/page.tsx` (275 lignes, recherche, dates, tri et page **hors de l'URL**, `:93-98`), `components/admin/super/AgencyModerationCard.tsx` (223), `agency-moderation.ts` (transitions `verify`/`unverify`/`suspend`/`reinstate`), `AgencyOnboardingDialog.tsx`, `retour-de-liste.ts`.

## Direction UX / Artistique

- Maquette : `/fr/playground/maquettes?p=console-f09-agences&a=a` — écrans « Super-admin », « Niveau Lecture : sans « Nouvelle agence » », « Vide après filtre », « Chargement », « Lecture en échec », bureau et téléphone — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- `PageDeConsole` : titre « Agences », sous-titre « Leur KYC, leur plan et leur activité. Ce qui attend une décision se lit dans la colonne KYC et dans les jetons. » ; « Nouvelle agence » par `<Geste geste="super_admin">`.
- **Jetons** (dans l'URL) : « Toutes · n » · « KYC à examiner · n » · « Passages en cours · n » (`super_admin` seul) · « Suspendues · n » · « Essai qui finit sous 7 j · n », comptes lus dans `meta.counts` ; recherche « Nom, ville, NINEA ou RCCM ».
- **Table de 40 px** (coque c, densité ×0,9), colonnes triables : Agence (nom, ville) · **KYC** (pastille + phrase : « Soumis il y a 3 j », « Vérifié jusqu'au 12 mars 2027 », « Expire dans 12 j » en ocre, « À compléter », « Rejeté ») · Plan (« Pro · 3 % », « Essai · 30 nov. ») · Biens · Membres · Revenu (30 j, F CFA) · Activité · Statut (Active, Inactive, Suspendue + motif en infobulle) · **une action** : « Examiner le KYC » (vers `/super-admin/kyc?dossier=<id>`) quand le KYC est soumis **et** que `platform.kyc.view` est porté, « Ouvrir » sinon.
- Pied : « 6 agences · triées par ce qui attend une décision, puis par activité · revenu des 30 derniers jours. » ; `viewer` : « … · lecture seule : la fiche s'ouvre en consultation. ».
- **Téléphone** (lisible) : lignes de 64 px (nom, ville, pastille KYC, plan), jetons défilants, aucune action de modération.
- `<title>` « Agences · Console Takussan » (`generateMetadata` ou titre de page cliente). Vocabulaire : plus de « Modération cross-tenant », « Dévérifier », « Licence » sans objet. `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Jeton « Passages en cours » montré au Support et à la Lecture | absent à ces niveaux | donnée : `pending_upgrade` et son compte sont réservés au `super_admin` (TCK-3080, page des passages réservée) |
| Colonne KYC détaillée (« Soumis il y a 3 j », « À compléter », « Rejeté · pièce illisible ») et jeton « KYC à examiner » pour le Support et la Lecture | « Vérifié jusqu'au … », « Expire dans 12 j » ou « Non vérifié » ; jeton absent | donnée : sous `platform.kyc.view`, l'API sert `kyc` réduit (TCK-3080, tranché : le `super_admin` seul lit le KYC, ADR-0047 § 1) |
| Noms, montants, échéances | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Décision 1a** : aucun « Vérifier », « Dévérifier », « Suspendre » ni « Lever » dans la liste ; `AgencyModerationCard.tsx` et les transitions `verify`/`unverify` d'`agency-moderation.ts` disparaissent (la fiche garde suspendre et lever, TCK-3084).
- **Le geste avant le lien**, pour les trois niveaux : « Nouvelle agence » au `super_admin` seul ; « Examiner le KYC » seulement si `/kyc` est ouvert au niveau (inventaire TCK-3035) ; tout `href` passe par l'inventaire.
- Filtres, recherche, dates, tri **et page dans l'URL** ; le lien vers la fiche porte la requête de la liste (`retour-de-liste.ts`, TCK-1742) et le retour la rend **entière**.
- **Pas de régression** (inventaire de l'audit, « Fonctions existantes : à garder ») : l'assistant « Nouvelle agence » (3 étapes, XOF par défaut, slug, administrateur, récapitulatif, toast « invitation envoyée à … ») ; filtres statut et vérification lus par l'accueil (`?status=`, `?is_verified=1`) ; dates de création ; tris nom (collation), membres, biens ; « Réinitialiser » désactivé sans filtre ; compte de résultats ; squelette, erreur, vide, pagination (15). **Retirés par décision** : les cartes, les transitions de modération dans la liste.
- `AgencyOnboardingDialog` et la page quittent la liste d'exceptions de la garde à cliquet de TCK-3037 si elles y figurent.

## Delta à produire

- [ ] Page refaite en `PageDeConsole` : jetons, recherche, table triable, action contextuelle, téléphone en liste.
- [ ] `AgencyModerationCard.tsx` retiré ; `agency-moderation.ts` réduit à `suspend`/`reinstate` (ou déplacé vers la fiche).
- [ ] Références gelées de `console-f09-agences` a=a et entrée dans `references/retenues.json`.
- [ ] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [ ] AC1 — `super_admin` : une agence au KYC soumis porte « Examiner le KYC » vers `/super-admin/kyc?dossier=<id>` ; une agence vérifiée porte « Ouvrir » ; **aucun** texte « Vérifier », « Dévérifier », « Suspendre » dans la page (assertion sur le DOM entier). Ablation : réintroduire la carte → rouge.
- [ ] AC2 — **Le geste avant le lien** : `viewer` ne voit ni « Nouvelle agence », ni « Examiner le KYC », ni les jetons « Passages en cours » et « KYC à examiner », et une agence au dossier soumis se lit « Non vérifié » ; `support` idem ; `super_admin` les voit tous. Ablation : retirer `<Geste>` de « Nouvelle agence » → le cas `viewer` rougit.
- [ ] AC3 — Le jeton « KYC à examiner » envoie `filter[kyc]=to_review`, son compte est `meta.counts.kyc_to_review`, et l'URL porte `?kyc=to_review` ; recharger la page garde le filtre ; ouvrir une fiche puis « ← Agences » rend recherche, tri **et** page.
- [ ] AC4 — La colonne KYC dit « Expire dans 12 j » (ocre) pour une agence `expiring` et « Vérifié jusqu'au 12 mars 2027 » pour une vérifiée ; le revenu se lit « 138 494 202 F ».
- [ ] AC5 — Lecture en échec (500) : état gris « Liste momentanément indisponible » + « Réessayer » ; 403 : « Réservé » ; vide après filtre : « Aucune agence ne correspond à ce filtre aujourd'hui. » + « Voir toutes les agences ».
- [ ] AC6 — Non-régression : l'assistant « Nouvelle agence » crée une agence (corps du `POST` inchangé) ; `?status=active&is_verified=1` venu de l'accueil filtre la table.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [ ] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3083.json` : les cinq écrans de l'approche a, persona et route, état reproduit, rôles des composants de données, zones identiques (coque), alias ; références **gelées par ce ticket**.
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9, ADR-0107), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1280, les neuf colonnes tiennent sans défilement horizontal ; à 1024 et 768, `scrollWidth − innerWidth = 0` (la table se replie en lignes sous `md`).

## Hors périmètre

- `?dossier=<id>` est lu par la file KYC de TCK-3085 ; livré avant elle, le lien ouvre la file sans sélection (acceptable, aucun refus).

- Le contrat d'API (TCK-3080) ; la fiche (TCK-3084) ; la décision KYC (TCK-3085).
- Les cartes enrichies (approche B) et la liste à fiche latérale (approche C).
- L'export de la liste.

## Notes d'implémentation

_(à remplir par implementing-specs)_
