---
id: TCK-3040
title: "Entrée de la console : la preuve de double facteur et la première activation disent le niveau, aux couleurs de la console"
status: done
phase: P2
family: full
estimate: S
wave: 101
created: 2026-12-03
updated: 2026-12-04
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

- [x] API : `level` dans les deux refus d'`EnsureSuperAdmin` et dans `enroll` / `confirm` ; tests.
- [x] Front : `EntreeConsoleDoubleFacteur` aux couleurs de la console avec le niveau ; l'en-tête de l'activation nomme le niveau et sa phrase d'aide ; textes `superAdmin.onboarding.*` réécrits sans « rôle super-admin ».
- [x] Références gelées de `console-entree` a=a (preuve, activation) et entrée dans `references/retenues.json`.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — API : un `support` sans preuve récente reçoit 403 `two_factor_step_up_required` avec `level: "support"` ; un `viewer`, `level: "viewer"`. Ablation : retirer `level` → rouge.
- [x] AC2 — Front : avec ce refus, l'écran affiche « Vous entrez dans la console en tant que Support » et la pastille « Console » ; sans `level`, l'écran actuel sans pastille de niveau.
- [x] AC3 — Un opérateur coopté au niveau `viewer` lit « Activation de votre accès Lecture à la console » et la phrase d'aide du niveau Lecture ; nulle part « super-admin » sur l'écran.
- [x] AC4 — Les parcours existants restent verts (anonyme → connexion avec `redirect`, refus de second facteur → écran dédié, sans geste → `/app`).

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3040.json` : écrans « Confirmez que c'est bien vous » et « Première activation (Support) », persona, route, état reproduit, alias.
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau. — preuve : bloc Fidélité du ticket, repris par les PR #1735/#1736.
- [x] AC-F6 — À 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- L'écran de connexion (téléphone d'abord, « Utiliser un e-mail et un mot de passe ») et la langue de `/auth/login` : famille 2.
- La langue des refus de l'API : le front les traduit par code (TCK-3037).
- La page réservée : TCK-3037.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **API** : `level` (niveau du `PlatformProfile` actif de l'appelant, `AuthRefusal::niveauDeConsole`) dans les deux refus d'`EnsureSuperAdmin` **et** dans celui de `RequireTwoFactor` sur `/api/admin/*` seulement. ⚠ **Écart au ticket, mesuré** : sur `/api/admin/me/abilities`, c'est `RequireTwoFactor` (groupe `api`) qui répond le premier ; sans lui, AC1 restait rouge. Ses autres refus (familles d'agence, réinitialisation) et `RequireRecentTwoFactor` ne changent pas. `enroll`/`confirm` rendent `level` (profil actif, sinon invitation acceptée, `super_admin` par défaut ; `null` sans cooptation : rien ne serait octroyé).
- **Tests API** : `SuperAdminConsoleEntryLevelTest` (7) ; `SuperAdminTwoFactorControllerTest` n'existe pas, les cas `enroll`/`confirm` vont dans `SuperAdminCooptationTest` (+4), où ces routes sont déjà éprouvées. Voisins verts (TwoFactor/*, cooptation, refus de console : 168). **Ablations** : `RequireTwoFactor` → 4 rouges, `EnsureSuperAdmin` → 2, `niveauAnnonce` → 3 ; md5 restaurés.
- **Front** : `RefusDoubleFacteur.niveau` (valeur inconnue jamais devinée) ; `EntreeConsoleDoubleFacteur` aux couleurs de la console (`EnteteDEntreeDeConsole` : liseré, pastille « Console »), cases étalées (`CasesDuCode etalees`), logique d'envoi partagée (`useEnvoiDePreuveRecente`) ; l'activation nomme le niveau et son aide une fois `enroll` répondu (avant : titre neutre). Textes `superAdmin.onboarding.*` réécrits, `superAdmin.entree.*` neufs (`wo` = `fr`). Réutilise `PastilleDeNiveau` de TCK-3037. Tests : harnais `rendre`/`doublerLApi` ; ablations front 3/3 rouges.
- **Fidélité** : références gelées `console-entree` a (6), entrée dans `retenues.json`, persona `console-support-sans-preuve` (jeton de l'outil sans preuve), fiche `TCK-3040.json` (écarts acceptés motivés). Preuve : téléphone 6 conformes · 5 écarts · 6 absents · 11,3 % ; bureau 1440 0 · 12 · 6 · 4,9 % (densité ×0,9). Activation (compte coopté créé à la main en base de dev, aucune persona semée) : téléphone 4 · 3 · 5 · 19,8 % ; bureau 0 · 7 · 9 · 6,9 %. Débord 0 à 390/768/1024/1440 sur les deux écrans.
- **Non repris** (fiche) : « Utiliser un code de récupération » (le step-up n'accepte que le TOTP), « redemandé dans 12 heures » (faux), la liste en 4 étapes et la colonne QR (le ticket garde l'assistant actuel), « Invitation de … · date » (hors contrat). AC-F2/AC-F5 : chiffres ci-dessus, à porter au tableau de la PR.

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes (2026-12-03, coque, briques, coque gelée) : voir l'historique git. Le bloc ci-dessous reprend la clôture du 2026-12-04 et la vérifie par un relevé frais sur l'arbre courant (`takussan-web/.fidelite/CLO3C/`).

Relevé frais (`console-support-sans-preuve`) : a-0 · 1440 0 conformes · 11 écarts · 1 · 1 absents · 4,4 % ; a-0 · téléphone
6 · 4 · 1 · 1 · 9,43 %. Rapports : `takussan-web/.fidelite/CLO08/TCK-3040-a-0-*`. Mêmes écarts que la passe du 2026-12-03,
tous classés : densité ×0,9 au bureau (titre 30 → 28, « Annuler » 14 → 12,6 de `Button`, tous les nœuds décalés de 3,6 à
43 px : choix écrit ci-dessus, ADR-0107) ; encres `foreground/85`, `foreground/75` rendues opaques (cat. 3) ; « Utiliser un
code de récupération » non repris, phrase « Saisissez le code à 6 chiffres… » ajoutée (choix écrits, fiche). AC-F2 et AC-F3
restent cochés ; a-1 non relevé (une invitation acceptée s'écrirait en base).

**Relevé de contrôle (clôture finale, 13:00)** — a-0 (`console-support-sans-preuve`), arbre courant : bureau 1440 0 conformes · 11 écarts · 1 · 1 absents · 4,4 % ; téléphone 6 · 4 · 1 · 1 · 9,43 % — comptes identiques à la clôture ci-dessus, tous classés. AC-F2 et F3 restent cochés.

#### AC-F5 — preuve complète (clôture finale, 2026-12-04)

Les deux écrans de la fiche × téléphone et 1440 (les appareils de la référence gelée). a-1 (« Première activation (Support) ») n'avait pas de relevé frais : **relevé** sur un opérateur coopté NEUF semé sous le verrou des semis (compte, invitation acceptée `metadata.level = support`, jeton : lignes neuves seulement, jeton dans un fichier privé `FIDELITE_JETONS`, `personas.json` inchangé), « Configurer maintenant » cliqué (étape « Scannez le QR code »), puis **tout défait** par un script éprouvé avant (trois répétitions ; compte des tables identique après, hors `jobs` et `scheduled_task_runs`, le planificateur).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels |
|---|---|---|---|---|
| a-0 · 1440 | 0 | 11 | 1 · 1 | 4,4 |
| a-0 · téléphone | 6 | 4 | 1 · 1 | 9,43 |
| a-1 · 1440 | 0 | 6 | 2 · 7 | 6,91 |
| a-1 · téléphone | 3 | 3 | 2 · 3 | 19,66 |

a-1, écarts classés : « Takussan », « Console » et le logo 3,6 px plus haut au bureau (densité ×0,9, ADR-0107, 4) ; pastille « Support » et « La double authentification est obligatoire… » remontées (bureau 34 et 60 px, téléphone 24 et 44 px) et centrées sur 576 px au lieu de la colonne de gauche — la liste en 4 étapes et la colonne QR de la maquette ne sont pas reprises (« l'assistant actuel », écart accepté `a-1-*` de la fiche, 4) ; absents de la maquette : « Scannez le QR code », « Vous ne pouvez pas scanner ?… », « Codes de récupération », « Télécharger en .txt », « J'ai sauvegardé… » et l'icône de téléchargement — les étapes de l'assistant actuel (même choix, 4) ; absents du produit : les icônes `check`, `smartphone`, `copy` de la liste en étapes (même choix, 4). Aucun écart sans catégorie : AC-F2 et F3 restent cochés.

**Rideaux** : a-0 `takussan-web/.fidelite/CLO08/TCK-3040-a-0-<appareil>/rideau.html` ; a-1 `takussan-web/.fidelite/F1F5/TCK-3040/a-1-<appareil>/rideau.html` (non versionnés).
