---
id: TCK-3040
title: "Entrée de la console : la preuve de double facteur et la première activation disent le niveau, aux couleurs de la console"
status: todo
phase: P2
family: full
estimate: S
wave: 101
created: 2026-12-03
updated: 2026-12-03
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#51-platformprofile-"
tags: [front, back, console, super-admin, double-facteur, onboarding, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Un opérateur sait où il entre et avec quel niveau avant d'y être : on n'annonce plus « Le rôle super-admin vient d'être attaché à votre compte » à un associé coopté en lecture, et l'écran qui demande le code dit « Vous entrez dans la console en tant que Support » ([ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) ; audit 08, § 4).

## Contrat de données

**Re-mesurer avant d'implémenter** (relevé du 2026-12-03, par lecture).

- **Preuve de double facteur** : le layout de la console reçoit `{doubleFacteur: code}` de `fetchPlatformAbilities` quand `EnsureSuperAdmin` refuse en 403 `two_factor_step_up_required` (`EnsureSuperAdmin.php:54`) ou `two_factor_required` (`:49`), sans niveau. **API** : ces deux refus d'`EnsureSuperAdmin` portent en plus `level` (le niveau du `PlatformProfile` actif **de l'appelant**, rien d'autre) ; `AuthRefusal::response` gagne un paramètre de données facultatif s'il n'en a pas. Les refus de `RequireRecentTwoFactor` et `RequireTwoFactor` ne changent pas. Front : `RefusDoubleFacteur` gagne `niveau`.
- **Première activation** (`/onboarding/super-admin`, `SuperAdminOnboardingWizard`) : l'assistant parle à `POST /api/auth/super-admin/2fa/{enroll,confirm}` ; le niveau vit dans l'invitation acceptée (`$invitation->metadata['level']`, que `confirm` lit déjà, `SuperAdminTwoFactorController.php:195`). **API** : la réponse d'`enroll` porte `level` (celui de l'invitation acceptée de l'appelant, `super_admin` par défaut comme `confirm`) ; celle de `confirm` aussi.
- Tests : `SuperAdminConsoleEntryLevelTest` (le 403 porte le niveau de l'appelant), `SuperAdminTwoFactorControllerTest` complété (`level` dans `enroll` et `confirm`, invitation `support` → `support`).

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-entree&a=a` — écrans « Confirmez que c'est bien vous » et « Première activation (Support) », bureau et téléphone — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes). L'écran « Page réservée » de la même page est porté par TCK-3037.
- **Preuve** : liseré terracotta de 4 px et pastille « Console » à côté de la marque ; « Confirmez que c'est bien vous » ; « Vous entrez dans la console en tant que » + pastille du niveau ; le champ du code à 6 cases, « Utiliser un code de récupération », « Annuler » → `/app`.
- **Activation** : « Activation de votre accès <Niveau> à la console », la phrase d'aide du niveau (`superAdmin.operatorLevels.*.hint`), puis l'assistant actuel (application d'authentification, codes de récupération).
- `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement.

## Contraintes strictes (métier)

- Le niveau rendu est **celui de l'appelant** : jamais celui d'un autre opérateur, jamais la matrice des gestes.
- **Pas de régression** (TCK-166, TCK-264, TCK-589, TCK-1203, TCK-926) : redirection d'un anonyme avec `redirect=` ; détour vers la configuration du second facteur ; écran dédié au refus de second facteur (pas de renvoi muet) ; `EnrolementDoubleFacteurExige` (motif « superAdmin ») pour un compte sans double facteur ; sans `platform.console.access` → `/app` ; `noindex, nofollow` ; sans invitation acceptée, `confirm` n'octroie rien (ADR-0047 § 4).
- Un refus sans `level` (API plus ancienne, ou profil absent) garde l'écran actuel, sans pastille.

## Delta à produire

- [ ] API : `level` dans les deux refus d'`EnsureSuperAdmin` et dans `enroll` / `confirm` ; tests.
- [ ] Front : `EntreeConsoleDoubleFacteur` aux couleurs de la console avec le niveau ; l'en-tête de l'activation nomme le niveau et sa phrase d'aide ; textes `superAdmin.onboarding.*` réécrits sans « rôle super-admin ».
- [ ] Références gelées de `console-entree` a=a (preuve, activation) et entrée dans `references/retenues.json`.
- [ ] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [ ] AC1 — API : un `support` sans preuve récente reçoit 403 `two_factor_step_up_required` avec `level: "support"` ; un `viewer`, `level: "viewer"`. Ablation : retirer `level` → rouge.
- [ ] AC2 — Front : avec ce refus, l'écran affiche « Vous entrez dans la console en tant que Support » et la pastille « Console » ; sans `level`, l'écran actuel sans pastille de niveau.
- [ ] AC3 — Un opérateur coopté au niveau `viewer` lit « Activation de votre accès Lecture à la console » et la phrase d'aide du niveau Lecture ; nulle part « super-admin » sur l'écran.
- [ ] AC4 — Les parcours existants restent verts (anonyme → connexion avec `redirect`, refus de second facteur → écran dédié, sans geste → `/app`).

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [ ] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3040.json` : écrans « Confirmez que c'est bien vous » et « Première activation (Support) », persona, route, état reproduit, alias.
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- L'écran de connexion (téléphone d'abord, « Utiliser un e-mail et un mot de passe ») et la langue de `/auth/login` : famille 2.
- La langue des refus de l'API : le front les traduit par code (TCK-3037).
- La page réservée : TCK-3037.

## Notes d'implémentation

_(à remplir par implementing-specs)_
