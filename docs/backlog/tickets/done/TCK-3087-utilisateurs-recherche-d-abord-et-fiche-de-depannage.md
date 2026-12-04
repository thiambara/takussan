---
id: TCK-3087
title: "Utilisateurs : la recherche d'abord et une table d'état (qui, verrou, vérifications) ; la fiche de dépannage — en-tête d'état complet, « Dépannage » séparé du menu « ⋯ » des gestes graves, « Consulter en tant que… » sur la fiche seulement, activité en deux onglets, rattachements (décisions 4a et 7a)"
status: done
phase: P1
family: front
estimate: L
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3081, TCK-3082]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#1-user"
tags: [front, console, super-admin, comptes, utilisateurs, support, impersonation, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le **support** retrouve une personne à partir de ce qu'elle dit au téléphone (nom, numéro, e-mail, référence de bail), reconnaît son état d'un coup d'œil (verrouillée, bloquée, sans double authentification, numéro non vérifié), puis **résout depuis une seule fiche** : diagnostic dans le premier écran, gestes réversibles à la main, gestes graves éloignés. Le `super_admin` ne consulte « en tant que » qu'après avoir lu la fiche, et seulement si c'est possible ([audit 09](../../../qa/audit-ux-2026-11/09-console-comptes-et-agences.md#5-utilisateurs--super-adminusers), chantier **D** ; décisions **4a** et **7a**).

## Contrat de données

Lit, de **TCK-3081** : `GET admin/users` (`who`, `locked_until`, `phone_verified_at`, `email_verified_at`, `two_factor_enabled`, `filter[search]` par bail, `filter[state]`, `filter[viewed_by_me]=1`, `meta.counts`, `meta.total_users`) ; `GET admin/users/{id}` (`profiles.agency_admin`, noms d'agence, `attachments`, `can_impersonate` / `impersonation_refusal` au `super_admin`, `operator`) ; `…/sessions` ; `…/activity?filter[side]=self|team`. Écrit (inchangés ; les gestes de dépannage exigent déjà `reason`, `SupportActionRequest`) : `force-password-reset`, `unlock`, `reset-2fa`, `revoke-sessions`, `DELETE sessions/{id}` (`platform.users.support`) ; `block` / `reactivate` (`platform.users.block`) ; `erase`, `impersonate`, `data-exports` (`super_admin`) — sous step-up comme aujourd'hui (`ProtectedActions::STEP_UP`, preuve TCK-1203).

Relevé du 2026-12-03 (à re-mesurer) : `app/(super-admin)/super-admin/users/page.tsx` (539, filtres dans l'URL, « Impersonifier » `:365`, `ImpersonationStartDialog` monté `:509`), `users/[id]/page.tsx` (22, serveur), `components/admin/super/user-detail.tsx` (611 : `UserDetailHeader`, `UserSupportActionsMenu`, `DataExportReasonDialog`, `UserProfilesSection` `:373-376`, `UserSessionsTable`, `UserActivityTimeline`, `SupportReasonDialog`), `UserLifecycleActions.tsx`, `AgencyCombobox.tsx`, `ImpersonationStartDialog.tsx`, `hooks/useImpersonation.ts`.

## Direction UX / Artistique

- Maquettes : `/fr/playground/maquettes?p=console-f09-utilisateurs&a=a` — écrans « Support · recherche par téléphone », « Super-admin · jeton « Verrouillés » », « Super-admin · récemment consultées », « Aucun résultat » ; et `?p=console-f09-utilisateur&a=a` — « Support · Awa verrouillée », « Support · menu « ⋯ » réduit », « Super-admin · menu « ⋯ » ouvert », « Dialogue « Consulter en tant qu'Awa Ndiaye » », « Admin d'agence (Moussa Diop) », « Opérateur visé (Pape Ndiaye) », « Aucune session (Bineta Faye) », bureau et téléphone — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).

**Liste**

- `PageDeConsole` : titre « Utilisateurs », sous-titre « Retrouver une personne et reconnaître son état : verrouillée, bloquée, sans double authentification. » ; **grand champ** « Nom, téléphone, e-mail ou référence de bail » en tête ; jetons d'état (Verrouillés, Bloqués, Sans double authentification, Téléphone non vérifié) avec leur compte ; filtres existants (rôle, agence, statut) derrière « Filtres » ; tout dans l'URL.
- Arrivée sans recherche : les **personnes récemment consultées** (`viewed_by_me`), « 6 personnes récemment consultées · cherchez pour en trouver d'autres parmi 18 240 ».
- Table de 40 px : Personne (nom, téléphone · e-mail) · **Qui** (« Locataire chez Dakar Immo », « Agent · Thiès Properties », « Opérateur · Support », « Cliente · aucune agence ») · **État** (Active ; « Verrouillée jusqu'à 14:30 » ; Bloquée) · **Sécurité** (trois pictogrammes à infobulle : e-mail, téléphone, double authentification) · Connexion · « Ouvrir ». Pied : « Les gestes (débloquer, réinitialiser, consulter en tant que…) sont sur la fiche de la personne. ». **Plus d'impersonation dans la liste** (4a).
- Aucun résultat : « Aucune personne pour « 77 999 » · Vérifiez le numéro, ou cherchez par nom, par e-mail ou par référence de bail (B-2024-031). ».

**Fiche**

- **En-tête d'état** : « ← Retour aux utilisateurs », nom, pastilles (Active, « Verrouillée jusqu'à 14:30 »), **qui** en clair avec les noms d'agence (admin d'agence compris), téléphone et e-mail **avec leur vérification**, double authentification, « inscrite le … · vue … ». Phrase de diagnostic quand elle s'applique (« Téléphone non vérifié : le code de connexion part par e-mail. »).
- **« Dépannage »** (contour, visible, `platform.users.support`) : « Débloquer » (si verrouillée), « Renvoyer l'accès » (= `force-password-reset`, **tranché à la rédaction** : le geste existant renommé, son texte dit ce qu'il fait), « Réinitialiser la double authentification », « Fermer toutes les sessions » — chacun avec son **motif court**, déjà exigé par l'API (3 caractères au moins ; « numéro de ticket accepté »), qui s'inscrit dans « Ce que l'équipe a fait ».
- **Menu « ⋯ »** filtré par niveau : `support` → « Bloquer… » ; `super_admin` → « Consulter en tant que … » (**seulement si `can_impersonate`**), « Exporter ses données… », « Bloquer… » / « Réactiver… », « Effacer le compte… » (séparé, `destructive`) ; sur un **opérateur** : « Exporter ses données… » seul et la phrase « Opérateur · Support — son niveau et sa double authentification se gèrent dans Opérateurs, par un super-administrateur. ».
- **« Consulter en tant que … »** : `ImpersonationStartDialog` **déplacé sur la fiche** (« Vous voyez son espace tel qu'elle le voit, en lecture seule, pendant 15 minutes. », motif ≥ 10, phrase « CONSULTER », second facteur, « Commencer la consultation ») ; « Quitter » la session ramène à cette fiche (déjà vrai).
- **Sessions** : appareil, lieu, quand, « Fermer » par session ; « Aucune session ».
- **Activité en deux onglets** : « Ce qu'elle a fait » (`side=self`) · « Ce que l'équipe a fait » (`side=team`, consultations comprises) ; « Voir dans l'audit » rendu **seulement** si `/audit` est ouvert au niveau.
- **Rattachements** : baux (→ rien de plus que le libellé pour le `support`), agences (→ fiche d'agence), demandes de droits et exports (`super_admin`, → registre) ; « Aucun rattachement · Ni bail, ni agence, ni demande en cours. ».
- **Téléphone** (lisible) : en-tête d'état, « Dépannage » en boutons pleine largeur, sessions, activité ; menu « ⋯ » en feuille du bas.
- `<title>` « Utilisateurs · Console Takussan » et « <nom> · Console Takussan ». Vocabulaire : plus de « cross-tenant », « Impersonifier », « Forcer reset password », « 2FA », « Export RGPD », « Email », « Votre profil actif » (refus d'opérateur : état « Réservé »). `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| « Verrouillée à 13:41 après 5 codes erronés » | « Verrouillée jusqu'à 14:30 ; le verrou se lève seul, ou maintenant avec « Débloquer ». » | donnée : seule l'heure de fin est servie (`LoginLock::lockedUntil`) |
| Lieu d'une session (« Dakar ») | absent | donnée : `ip` et `user_agent` sont servis `null` (`UserDetailController::sessions`) ; l'appareil vient du nom du jeton |
| Rattachement « Demande de droits · Accès » montré au Support (sans lien) | absent pour le Support | donnée : `attachments.privacy_requests` réservé au `super_admin` (TCK-3081 ; le registre lui est réservé) |
| Noms, baux, dates | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **4a** : « Consulter en tant que » n'existe que sur la fiche, et seulement si `can_impersonate` est vrai — le front **ne recalcule pas** la règle.
- **Le geste avant le lien**, pour les trois niveaux : `viewer` → « Réservé » sur la liste et la fiche (TCK-3037) ; `support` → aucun geste `super_admin` rendu, aucun lien vers `/audit`, le registre, les exports ; chaque lien par l'inventaire. `user-detail.tsx`, `UserLifecycleActions.tsx`, `users/page.tsx` passent par `usePeutAgir`/`<Geste>` (garde à cliquet de TCK-3037).
- **Gestes graves** : bloquer, réactiver, effacer gardent motif, phrase (BLOQUER, REACTIVER, EFFACER) et preuve de double facteur (TCK-1203) ; l'effacement refusé liste les obligations ouvertes.
- **Pas de régression** (inventaire de l'audit) : liste — tous les filtres dans l'URL (recherche différée, rôle, agence à recherche, statut, e-mail vérifié, 2FA), compte de résultats, « Réinitialiser », squelette, erreur, vide, pagination (20) ; fiche — pastilles statut, rôles avec agence, « Verrouillé jusqu'à » (TCK-1775), « Doit reconfigurer sa 2FA », « Débloquer » seulement si verrouillé, export avec motif en liste (support, demande légale, demande de la personne, autre), profils d'agent et de bailleur avec lien vers `?tab=team` de l'agence, prestataire, activité traduite et « via l'impersonation de … », révocation d'une session avec confirmation, toast « effacement planifié le … ». **Retirés par décision** : « Impersonifier » dans la liste.

## Delta à produire

- [x] Liste refaite (recherche en tête, jetons, table d'état, arrivée « récemment consultées ») ; `ImpersonationStartDialog` retiré de la liste.
- [x] Fiche refaite (en-tête d'état, « Dépannage », menu « ⋯ », consultation sur la fiche, sessions, activité à deux onglets, rattachements) ; `UserProfilesSection` lit `agency_admin`.
- [x] `generateMetadata` (fiche) au nom de la personne.
- [x] Références gelées de `console-f09-utilisateurs` et `console-f09-utilisateur` a=a et entrées dans `references/retenues.json`.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — Liste : la recherche « 77 412 » envoie `filter[search]=77 412` et l'URL le porte ; « B-2024-031 » trouve la locataire ; la colonne « Qui » lit « Locataire chez Dakar Immo », « Opérateur · Support » — jamais `agency_admin` ni « — » pour une personne rattachée.
- [x] AC2 — **4a** : aucun « Impersonifier » ni « Consulter en tant que » dans la liste (DOM entier, `super_admin`). Fiche `super_admin` : « Consulter en tant que » présent pour `can_impersonate: true`, **absent** pour `false` (opérateur, soi, bloqué) ; le dialogue envoie le motif et passe par la preuve de double facteur. Ablation : ignorer `can_impersonate` → rouge.
- [x] AC3 — **7a** : `support` sur une personne verrouillée lit « Débloquer », « Renvoyer l'accès », « Réinitialiser la double authentification », « Fermer toutes les sessions » hors du menu, et dans « ⋯ » **seulement** « Bloquer… » ; `super_admin` lit en plus, dans « ⋯ », « Exporter ses données… » et « Effacer le compte… » — jamais hors du menu.
- [x] AC4 — Admin d'agence : « Admin de Dakar Immo » dans l'en-tête et un rattachement vers la fiche de Dakar Immo ; jamais « Aucun profil agence » ni « agence 1 ».
- [x] AC5 — « Ce que l'équipe a fait » montre « Pape Ndiaye a réinitialisé sa double authentification · ticket 4821 » ; « Ce qu'elle a fait » ne contient aucune consultation de fiche.
- [x] AC6 — `support` : aucun lien vers `/super-admin/audit`, `/super-admin/privacy-requests` ; `viewer` sur `/super-admin/users/2` : « Réservé », zéro appel à `admin/users/2*`.
- [x] AC7 — Un geste de dépannage n'est envoyé qu'avec un motif d'au moins 3 caractères (« ticket 4833 » suffit), envoyé en `reason` ; bouton inactif en dessous.
- [x] AC8 — Non-régression (inventaire de l'audit) : filtres rôle, agence, statut, e-mail vérifié, 2FA dans l'URL ; « Débloquer » absent d'un compte non verrouillé ; bloquer, réactiver, effacer gardent phrase, motif et preuve de double facteur ; un effacement refusé liste ses obligations ; « via l'impersonation de … » se lit dans l'activité ; une session se ferme seule, confirmée.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3087.json` : les onze écrans des deux pages (approche a), persona et route, état reproduit, rôles des composants de données, zones identiques (coque), alias ; références **gelées par ce ticket**.
- [x] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, la table garde ses six colonnes et la fiche ses deux colonnes (dépannage et activité · sessions et rattachements) ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- Les contrats d'API (TCK-3081) ; la gestion d'un opérateur (TCK-3088).
- La liste et la fiche côte à côte (approche B) ; le parcours par symptôme (approche C, aide future du bloc « Dépannage »).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- Liste : `components/admin/super/utilisateurs/ListeDesUtilisateurs.tsx` (recherche, 4 jetons d'état + « Filtres », table à 6 colonnes, arrivée `viewed_by_me` avec comptes lus à part) ; plus aucune impersonation (4a).
- Fiche : `user-detail.tsx` refaite (en-tête d'état, « Débloquer », « Dépannage », menu « ⋯ » DropdownMenu / FeuilleDuBas, sessions, activité self/team, rattachements avec `agency_admin` et baux) ; `UserLifecycleActions` devient l'hôte du dialogue ; « Consulter en tant que … » lit `can_impersonate` tel quel.
- Tests : `utilisateurs/__tests__/{liste,fiche,garde}.test.tsx` (39) remplacent 7 fichiers absorbés (ADR-0140). Ablations rouges (9) : `can_impersonate` ignoré, liens audit/registre au support, export au support, filtre du cycle de vie, « Dépannage », « Débloquer » et « Fermer » sans `users.support`, motif minimum 0, garde de page retirée.
- **Écart au ticket — `generateMetadata`** : la page serveur garde un titre statique (« Utilisateur · Console Takussan ») ; le nom se pose côté client par `<title>` après la lecture. Lire la fiche dans `generateMetadata` tracerait une consultation de plus et lirait avant la garde (AC6).
- Écarts de données (fiche de fidélité) : pas de début de verrou, pas de lieu de session, pas de genre ; jetons « Opérateurs »/« Agence » remplacés par les jetons d'état du ticket.
- Références `console-f09-utilisateurs` (4 écrans) et `console-f09-utilisateur` (7) gelées ; AC-F6 relevé (CDP, 2026-12-03, fiche rendue : h1 au nom) : `scrollWidth − innerWidth = 0` à 390, 768, 1024, 1280, feuille « ⋯ » au téléphone, six colonnes et fiche en deux colonnes à 1280 ; AC-F2 à F5 restent au relevé de la PR.
- `<title>` : la liste et la fiche l'imposent par effet (`document.title`) — relevé au navigateur : le `<title>` client seul perdait contre celui des métadonnées (un `layout.tsx` aurait ouvert une frontière i18n, `check-i18n-namespaces`).

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes (2026-12-03, clôture, 09b, briques, coque gelée) : voir l'historique git.

Relevés frais de tous les écrans de la fiche, après la dernière modification de la page : outil `scripts/fidelite/fidelite.mjs`, `releve` en série (`--attente 2500`), puis `compare` contre les références gelées. La fiche `TCK-3087.json` étend `TCK-3036.json`. Appareils : téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9). Front `localhost:3001`, API `:8002`. Les états absents de la base de dev sont semés dans des lignes NEUVES, sous le verrou `semis`, puis annulés : différence des tables après annulation limitée à `jobs` et `scheduled_task_runs` (le planificateur), plus les lignes `activity_log` « consultation de données personnelles » que la lecture d'une fiche écrit (comportement du produit, non semé). Les états vides passent par `--fixtures` (lecture BFF réécrite), les chargements par un perturbateur qui retient la lecture puis `resetQueries`. Rapports : `takussan-web/.fidelite/CLO3/TCK-3087/` (non versionné).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones (≤ 0,5 %) |
|---|---|---|---|---|---|
| utilisateur a-0 · telephone | 20 | 5 | 1 · 11 | 8,23 | en-tête 0,01 |
| utilisateur a-0 · 1440 | 63 | 16 | 3 · 15 | 3,66 | rail 0,17 · colonne 0 |
| utilisateur a-0 · 1280 | 57 | 22 | 3 · 15 | 4,28 | rail 0,17 · colonne 0 |
| utilisateur a-1 · telephone | 20 | 5 | 1 · 11 | 8,23 | en-tête 0,01 |
| utilisateur a-1 · 1440 | 63 | 18 | 3 · 15 | 4,54 | rail 0,17 · colonne 0 |
| utilisateur a-1 · 1280 | 57 | 24 | 3 · 15 | 5,22 | rail 0,17 · colonne 0 |
| utilisateur a-2 · telephone | 20 | 5 | 1 · 11 | 8,23 | en-tête 0,01 |
| utilisateur a-2 · 1440 | 78 | 30 | 3 · 18 | 4,9 | rail 0,09 · colonne 0,04 |
| utilisateur a-2 · 1280 | 72 | 36 | 3 · 18 | 5,62 | rail 0,09 · colonne 0,04 |
| utilisateur a-3 · telephone | 20 | 5 | 1 · 11 | 8,23 | en-tête 0,01 |
| utilisateur a-3 · 1440 | 77 | 33 | 6 · 21 | 19,33 | rail 0,09 · colonne 0,04 |
| utilisateur a-3 · 1280 | 71 | 39 | 6 · 21 | 21,38 | rail 0,09 · colonne 0,04 |
| utilisateur a-4 · telephone | 20 | 5 | 1 · 11 | 8,23 | en-tête 0,01 |
| utilisateur a-4 · 1440 | 70 | 27 | 9 · 14 | 2,75 | rail 0,09 · colonne 0,03 |
| utilisateur a-4 · 1280 | 70 | 27 | 9 · 14 | 3,26 | rail 0,09 · colonne 0,03 |
| utilisateur a-5 · telephone | 20 | 5 | 1 · 11 | 8,23 | en-tête 0,01 |
| utilisateur a-5 · 1440 | 67 | 27 | 5 · 41 | 6,88 | rail 0,09 · colonne 0,03 |
| utilisateur a-5 · 1280 | 67 | 27 | 5 · 40 | 7,93 | rail 0,09 · colonne 0,03 |
| utilisateur a-6 · telephone | 20 | 5 | 1 · 11 | 8,23 | en-tête 0,01 |
| utilisateur a-6 · 1440 | 57 | 20 | 3 · 14 | 2,77 | rail 0,17 · colonne 0 |
| utilisateur a-6 · 1280 | 54 | 23 | 3 · 14 | 3,28 | rail 0,17 · colonne 0 |
| utilisateurs a-0 · telephone | 27 | 6 | 1 · 11 | 6,4 | en-tête 0,01 · onglets 0 |
| utilisateurs a-0 · 1440 | 54 | 20 | 6 · 14 | 2,31 | rail 0,17 · colonne 0 |
| utilisateurs a-0 · 1280 | 54 | 20 | 6 · 14 | 2,39 | rail 0,17 · colonne 0 |
| utilisateurs a-1 · telephone | 27 | 6 | 1 · 11 | 6,4 | en-tête 0,01 · onglets 0 |
| utilisateurs a-1 · 1440 | 69 | 28 | 7 · 13 | 2,02 | rail 0,09 · colonne 0,04 |
| utilisateurs a-1 · 1280 | 69 | 28 | 7 · 13 | 2,16 | rail 0,09 · colonne 0,04 |
| utilisateurs a-2 · telephone | 27 | 6 | 1 · 11 | 6,4 | en-tête 0,01 · onglets 0 |
| utilisateurs a-2 · 1440 | 69 | 59 | 35 · 13 | 4,37 | rail 0,09 · colonne 0,03 |
| utilisateurs a-2 · 1280 | 69 | 59 | 35 · 13 | 4,58 | rail 0,09 · colonne 0,03 |
| utilisateurs a-3 · telephone | 27 | 6 | 1 · 11 | 6,4 | en-tête 0,01 · onglets 0 |
| utilisateurs a-3 · 1440 | 54 | 7 | 5 · 13 | 1,84 | rail 0,17 · colonne 0 |
| utilisateurs a-3 · 1280 | 54 | 7 | 5 · 13 | 1,93 | rail 0,17 · colonne 0 |

États : Awa Ndiaye semée (téléphone `77 412 33 21`, verrouillée, deux sessions, bail B-2024-031 chez Dakar Immo, demande d'accès, activité dont la double authentification réinitialisée par Pape Ndiaye, ticket 4821). Liste a-0 sur `?search=77 412` au niveau Support ; a-3 (aucun résultat) au niveau Support, comme la maquette : la fiche disait `super-admin`, corrigée. Fiche a-1, a-2 (menu des gestes) et a-3 (« Consulter en tant que… ») par perturbateur. Téléphone : les références de chaque page sont identiques ; un relevé par page, copié.

**Défauts corrigés** : aucun dans la page ; la fiche `TCK-3087.json` (persona de « Aucun résultat ») est corrigée.

**Écarts acceptés propres à la page** :
- **1 · Donnée** : verrou à 12:27 contre 14:30 (« Verrouillée jusqu'à » suit l'heure du semis), « jamais connectée », lieu de session, activité réelle (« Paiement encaissé », « Lien de paiement envoyé ») contre l'activité dessinée, ordre des sessions, adresse du bien.
- **4 · Choix assumé** (`## Livraison`, « Écarts de données ») : pas de début de verrou, pas de lieu de session, pas de genre ; jetons « Opérateurs »/« Agence » remplacés par les jetons d'état du ticket, plus « Filtres ».
- **2 · Brique** : dialogue « Consulter en tant que » (a-3 : 19 à 21 % sous le voile de `ui/Dialog`).

**AC-F3** : « Locataire chez » (rattachement rendu en lien, appariement), « Ce que l'équipe a fait » (onglet rendu, l'activité de l'équipe sous l'autre onglet), jetons de la maquette (`## Livraison`) ; motif commun pour le reste.

**AC-F4** : toutes les zones ≤ 0,5 % sur les 33 relevés. La barre d'onglets du téléphone au niveau Support (liste, a-0 à a-3) était à 2,82 % (« Menu » allumé contre « Recherche ») : la coque l'a tranché et corrigé (0a35eaa8a) ; re-relevé sur la liste semée, 0 %.

**Écarts acceptés communs à la famille** (ADR-0142, « La coque gelée (2026-12-04) », cités et non rouverts) :
- **2 · Brique partagée** : `ui/Dialog` (voile, position — position résolue, lot fidélité 5 —, largeur ; rail, colonne et tête de page à 75-99 % sous le voile de tout dialogue, feuille ou visionneuse) ; filet transparent de `Button` (`bordure 0 → 1` ; résolu, lot fidélité 5) ; pastille d'état 22/12 ; `X` de fermeture 14,4 contre 18 px ; trait 2 contre 1,9 des icônes lucide ; `EmptyState` et `EtatDeLecture` (icône, largeur de la description ; `EmptyState` résolu, lot fidélité 5).
- **3 · Encre opaque** (TCK-658) : entrées de la colonne et icônes de la barre du téléphone `rgba(31,24,17,0.8)` → `rgb(76,70,65)`, et tout texte atténué de la maquette rendu en `text-encre-douce` / `text-muted-foreground`.
- **5 · Appariement de l'outil** : cellule `td` de 40 px de la maquette appariée à la pastille du produit (`hauteur 40 → 22`, `fond`, `rayon`, `marges`) ; libellés appariés à un homonyme d'une autre région (en-tête de colonne et libellé de dialogue, puce et ligne) ; écrans du téléphone sans `ligne …` déclarée côté maquette (`AM ligne …`).

**AC-F3 — absents, motif commun** : « Aller au contenu principal » (lien d'évitement `sr-only` du produit, absent des maquettes) et « Service dégradé » (pastille de la colonne quand le courrier de dev est en repli, état de l'environnement) sont absents de la maquette sur tous les écrans. Le fil « … » de la maquette contre « Retour aux … » du produit est l'en-tête de détail de la coque (ADR-0142, coque gelée). Tout autre absent est nommé ci-dessous avec sa catégorie.
