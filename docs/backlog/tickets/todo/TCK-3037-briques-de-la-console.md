---
id: TCK-3037
title: "Console : les briques du geste — garde de page « Réservé », usePeutAgir et <Geste>, PageDeConsole, SousNavigation à la place de RadarNav, BoostsNav et de l'index Système"
status: todo
phase: P1
family: full
estimate: L
wave: 101
created: 2026-12-03
updated: 2026-12-03
depends_on: [TCK-3035]
blocks: [TCK-3036, TCK-3038, TCK-3039]
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#51-platformprofile-"
tags: [front, back, console, super-admin, gestes, securite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Un opérateur `viewer` ou `support` ne tombe jamais sur un refus : une page qui ne lui est pas ouverte lui dit, dans la coque et en français, qu'elle est réservée et à quel niveau, sans rien charger ; un bouton qu'il ne peut pas suivre ne lui est pas montré ; une panne se lit « momentanément indisponible », jamais comme un refus ([ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) § 2).

## Contrat de données

**API (petit, prescriptif).** `GET /api/admin/me/abilities` (`PlatformAbilityController`) rend en plus `minimum_levels: {<geste>: 'viewer' | 'support' | 'super_admin'}`, dérivé de `PlatformAbility::forLevel()` (le plus bas niveau qui porte le geste). C'est ce qui permet à l'état « Réservé » de nommer le niveau requis **sans recopier la matrice** côté front (ADR-0047 § 2). Test : `PlatformAbilityControllerTest` (une valeur par niveau ; un geste ajouté à l'énum apparaît sans autre changement).

**Front.**

- La garde de page lit le geste de la route courante dans l'inventaire (TCK-3035) et les gestes de l'opérateur, **avant de monter la page** : aucune requête de la page ne part quand le geste manque. **Deux faces**, parce que 16 pages lisent côté serveur (relevé du 2026-12-03 : `page.tsx` de l'accueil, `web-vitals`, `plans`, `tags`, `privacy-requests`, `system`, `audit`, `users/[id]`, `radar/targets/[id]`, `radar/advertisers/[id]`, `…/publish`, `radar/[id]`, `agencies/[id]`, `credits/[agencyId]`, `reports`, `payouts`) et qu'une garde montée par la coque cliente ne les arrête pas : (1) côté client, autour de `{children}` dans la coque ; (2) côté serveur, un appel en tête de chaque page serveur, **avant toute lecture**, sur le patron de `garderPageAdmin` / `PAGES_ADMIN` de `/app` (ADR-0064), qui rend « Réservé » à partir des gestes déjà lus par le layout (`fetchPlatformAbilities`, mémoïsé par requête). La garde de recensement de TCK-3035 rougit sur une page serveur qui ne l'appelle pas.
- Les erreurs d'API se classent par `lib/nature-de-l-erreur.ts` : un 403 (code `auth.super_admin_required`, `auth.platform_ability_required` ou voisin — **re-mesurer les codes** dans `EnsureSuperAdmin` et `EnsurePlatformAbility`) rend l'état « Réservé » ; toute autre erreur rend « momentanément indisponible · Réessayer ». Le `message` brut de l'API n'est jamais affiché.

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-entree&a=a`, écran « Page réservée (Support sur Reversements) », bureau et téléphone ; et les états « Une lecture en échec (pas un refus) » de `?p=console-accueil&a=a` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- **« Réservé »** (dans la coque, navigation intacte) : pastille ronde de 48 px à cadenas, surtitre = nom de la page (« Reversements »), titre « Cette page est réservée aux super-administrateurs. » (ou « … aux niveaux Support et Super-admin. » selon `minimum_levels`), « Votre niveau : » + pastille du niveau, bouton primaire « Retour à l'accueil ». Au téléphone, même contenu sous l'en-tête de 56 px titré du nom de la page.
- **Lecture en échec** : gris, jamais rouge ; « Compte momentanément indisponible » ou « Lecture momentanément indisponible » + « Réessayer ».
- **`SousNavigation`** : onglets soulignés en tête de page (la primitive des onglets de `PageHeader`, `ONGLETS_DE_PAGE`, collés sous l'en-tête au téléphone), un onglet = une route, filtrés par geste ; un compteur ou un point facultatif par onglet (la pastille des relances dues du Radar se garde).
- Textes au vouvoiement, `fr`/`en`/`wo` (`wo` = le texte français tel quel).

## Contraintes strictes (métier)

- **Le geste avant le lien** : une page ouverte par URL sans le geste rend « Réservé » ; un bouton, un lien de fiche ou une action sans le geste n'est pas rendu (ni désactivé, ni grisé : absent). La règle vaut **en plus** du refus de l'API, jamais à sa place.
- La sentinelle `'super_admin'` de l'inventaire se juge par `level === 'super_admin'`, comme `can()` sans argument aujourd'hui.
- **Non-fuite** : la garde de page n'émet aucune requête de la page refusée — sinon le refus de l'API arrive quand même, et l'écran le montre une fraction de seconde.
- **Pas de régression** : les gestes déjà lus par `users/page.tsx`, `user-detail.tsx`, `agency-detail.tsx`, `UserLifecycleActions.tsx`, la console IA et les écrans du Radar gardent leur comportement (ils passent par `usePeutAgir`, sans changer ce qu'ils montrent) ; `RadarNav` : ses cinq onglets, leur ordre, la pastille des relances dues ; `BoostsNav` : ses quatre onglets.
- **Où `<Geste>` s'applique dans ce ticket** — aux seuls composants qu'un `viewer` ou un `support` peut atteindre une fois la garde de page posée (relevé du 2026-12-03, à re-mesurer) :
  - `AgencyOnboardingDialog` (« Nouvelle agence », sur `/agencies`, ouverte au `viewer`) ;
  - `moderation.tsx` et `super-admin/ReviewActionsModal.tsx` (décisions de modération : `super_admin` seul, ADR-0047 § 1 ; le `support` lit) ;
  - `radar/annonceur/DelierCompte.tsx`, `RelanceActivation.tsx`, `useGestesDePrise.ts`, `radar/fiche/useGestesFiche.ts`, `useCorrectionsFiche.ts`, `PanneauProvenances.tsx`, `RadarDroppedPhones.tsx`, `radar/cibles/PanneauCible.tsx`, `RadarIntakeSheet.tsx` : chaque geste confronté à **sa** route (`admin-radar.php`) ; ce qui exige `radar.publish` ou aucune déclaration est masqué au `support`.
  - Les autres composants à mutation sans geste (`alerts.tsx` → TCK-3039 ; `announcements`, `failed-jobs`, `feature-flags`, `FileDePropositions`, `integrations`, `kyc-queue`, `maintenance`, `notification-templates`, `payments`, `PhotosDeQuartiers`, `platform-settings`, `PrivacyRequestsConsole`, `CreatePrivacyRequestForm`, `CrossTenantAuditTable`, `SuperAdminPropertiesTable`, `TextesDuLieu`, `ai/*`, `super-admins/page.tsx`, `InviteSuperAdminModal`) ne sont montés que sur des pages `'super_admin'` : la garde de page suffit ; **chaque ticket de famille (9 à 13) les passe par `<Geste>` en reprenant sa page**. La garde ci-dessous les liste et ne peut que décroître.

## Delta à produire

- [ ] API : `minimum_levels` dans `GET /api/admin/me/abilities` ; type front mis à jour ; parité gardée par `platform-abilities.parity.test.ts`.
- [ ] `usePeutAgir(geste)` et `<Geste geste>` (rend ses enfants ou rien) ; `usePlatformAbilities` reste la source.
- [ ] La garde de page à deux faces (coque cliente ; appel en tête des pages serveur) et l'état « Réservé » ; le recensement de TCK-3035 complété (toute page serveur appelle la garde).
- [ ] `PageDeConsole` : en-tête (`PageHeader`), `SousNavigation` facultative, `DataState` dont le 403 rend « Réservé » et l'erreur rend l'état gris avec « Réessayer » ; pour les pages refaites par les familles 9 à 13.
- [ ] `SousNavigation` sur l'inventaire ; branchée sur Santé (`/system/health`, `/system/jobs`, `/system/scheduler`), Paramètres (`/settings`, `/feature-flags`, `/integrations`), Référentiels (`/tags`, `/geo`, `/tags/proposals`, `/enums`), Rapports (`/reports`, `/web-vitals`), Mise en avant (remplace `BoostsNav`), Radar (remplace `RadarNav`, pastille des relances gardée).
- [ ] `<Geste>` sur les composants listés ci-dessus.
- [ ] **Garde à cliquet** (test) : tout fichier sous `components/admin/super/`, `components/super-admin/`, `components/boost/admin/` et `app/(super-admin)/` qui appelle une mutation (`useMutation`, `useApiMutation`, `apiRequest` en `POST`/`PATCH`/`PUT`/`DELETE`) importe `usePeutAgir` ou `<Geste>`, **ou** figure sur une liste d'exceptions — chaque exception nommant la page `'super_admin'` qui la monte ; la liste ne peut que rétrécir (un ajout rougit).
- [ ] Tests (harnais `rendre` / `doublerLApi()`, TCK-3010).

## Critères d'acceptation

- [ ] AC1 — `support` ouvre `/super-admin/payouts` (page qui lit côté serveur) : « Reversements », « Cette page est réservée aux super-administrateurs. », « Votre niveau : Support », « Retour à l'accueil » ; **aucune** lecture de reversements, ni par la page serveur (lecteur serveur doublé, zéro appel) ni par le navigateur (`await api.auRepos()`). Même assertion sur une page cliente (`/super-admin/kyc`). Ablation, pour chaque face : retirer la garde → la lecture part et le test rougit.
- [ ] AC2 — `viewer` ouvre `/super-admin/users` : « … réservée aux niveaux Support et Super-admin. » (lu dans `minimum_levels`) ; ni « Your operator level does not allow this action. » ni aucun `message` d'API dans le DOM.
- [ ] AC3 — Une page ouverte dont la lecture rend 500 affiche l'état gris « momentanément indisponible » et « Réessayer » ; un 403 tardif (geste retiré entre-temps) affiche « Réservé ». Aucun des deux n'emploie `text-destructive`.
- [ ] AC4 — `viewer` sur `/super-admin/agencies` ne voit pas « Nouvelle agence » ; `super_admin` la voit. `support` sur `/super-admin/moderation` ne voit aucun bouton de décision et lit la file.
- [ ] AC5 — `viewer` sur `/super-admin/system/health` voit les onglets « État » et « Planificateur », pas « Tâches en échec » ; `super_admin` voit les trois. Les cinq onglets du Radar, la pastille des relances et les quatre onglets de la mise en avant sont rendus comme avant (relevé avant/après à 1440 et 390).
- [ ] AC6 — La garde à cliquet est verte sur l'arbre livré ; ajouter un `useMutation` dans un composant neuf sous `components/admin/super/` la fait rougir ; ajouter une exception la fait rougir (ablations écrites dans la PR).
- [ ] AC7 — `RadarNav.tsx` et `BoostsNav.tsx` n'existent plus et rien ne les importe.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) — pour l'état « Réservé » seul :

- [ ] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3037.json` (modèle de TCK-2684) : écran « Page réservée » de `console-entree` a=a, bureau et téléphone ; références **gelées par ce ticket** (aucune référence `console-*` n'existe au 2026-12-03 : `fidelite geler`, et l'entrée dans `references/retenues.json`).
- [ ] AC-F2 — À 390 × 844 et 1440 × 900 (densité ×0,9, [ADR-0107](../../../adr/0107-la-densite-du-bureau-est-un-jeu-de-jetons.md)), `fidelite compare` ne rend aucun écart hors tolérance d'ADR-0106 § 5, ou chaque écart figure au tableau « écarts acceptés » de la PR avec son motif. La coque autour est hors de la comparaison tant que TCK-3036 n'est pas fusionné (zone exclue de la fiche).
- [ ] AC-F3 — Aucun libellé ni icône de la maquette absent sans alias ou motif écrit.
- [ ] AC-F5 — Preuve dans la PR : par écran et par appareil, `conformes · écarts · absents · % pixels`, et le chemin du rideau.

## Hors périmètre

- La coque claire et ses cotes (TCK-3036) ; l'accueil (TCK-3038) ; les alertes (TCK-3039).
- Les onglets « Biens · Avis · Conversations » de la modération (famille 11) ; reprendre chaque page au pixel (familles 9 à 13).
- `ListeFiltrable`, `GabaritDeFiche`, `ConfirmActionDialog` comme seule porte des actions destructives (briques candidates du relevé, à ouvrir avec la première famille qui en a besoin).

## Notes d'implémentation

_(à remplir par implementing-specs)_
