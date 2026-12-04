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
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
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

### Fidélité (passe du 2026-12-03)

Dernier relevé, après la dernière modification, contre les références gelées (`FIDELITE_BASE_MAQUETTES=http://localhost:3001`), téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9).

| écran · appareil | conformes | écarts | absents | % pixels |
|---|---|---|---|---|
| console-f09-utilisateur a-0 · telephone | 0 | 12 | 40 | 15.48 % |
| console-f09-utilisateur a-0 · bureau-1440 | 25 | 20 | 29 | 4.51 % |
| console-f09-utilisateur a-0 · bureau-1280 | 25 | 20 | 29 | 4.9 % |
| console-f09-utilisateur a-1 · telephone | 0 | 12 | 44 | 82.41 % |
| console-f09-utilisateur a-1 · bureau-1440 | 25 | 22 | 29 | 5.48 % |
| console-f09-utilisateur a-1 · bureau-1280 | 25 | 22 | 29 | 5.93 % |
| console-f09-utilisateur a-2 · telephone | 0 | 12 | 55 | 57.65 % |
| console-f09-utilisateur a-2 · bureau-1440 | 31 | 29 | 33 | 5.7 % |
| console-f09-utilisateur a-2 · bureau-1280 | 31 | 29 | 33 | 6.18 % |
| console-f09-utilisateur a-3 · telephone | 0 | 12 | 55 | 57.65 % |
| console-f09-utilisateur a-3 · bureau-1440 | 31 | 25 | 47 | 79.01 % |
| console-f09-utilisateur a-3 · bureau-1280 | 31 | 25 | 47 | 76.64 % |
| console-f09-utilisateur a-4 · telephone | 0 | 13 | 43 | 15.52 % |
| console-f09-utilisateur a-4 · bureau-1440 | 31 | 25 | 25 | 3.25 % |
| console-f09-utilisateur a-4 · bureau-1280 | 31 | 25 | 25 | 3.52 % |
| console-f09-utilisateur a-5 · telephone | 0 | 10 | 50 | 18.57 % |
| console-f09-utilisateur a-5 · bureau-1440 | 31 | 23 | 45 | 6.97 % |
| console-f09-utilisateur a-5 · bureau-1280 | 31 | 23 | 45 | 7.88 % |
| console-f09-utilisateur a-6 · telephone | 0 | 12 | 40 | 15.48 % |
| console-f09-utilisateur a-6 · bureau-1440 | 25 | 25 | 18 | 3.24 % |
| console-f09-utilisateur a-6 · bureau-1280 | 25 | 25 | 18 | 3.51 % |
| console-f09-utilisateurs a-0 · telephone | 8 | 7 | 14 | 6.44 % |
| console-f09-utilisateurs a-0 · bureau-1440 | 26 | 7 | 35 | 2.93 % |
| console-f09-utilisateurs a-0 · bureau-1280 | 26 | 7 | 35 | 3.07 % |
| console-f09-utilisateurs a-1 · telephone | 4 | 7 | 29 | 7.64 % |
| console-f09-utilisateurs a-1 · bureau-1440 | 32 | 11 | 38 | 2.79 % |
| console-f09-utilisateurs a-1 · bureau-1280 | 32 | 11 | 38 | 2.98 % |
| console-f09-utilisateurs a-2 · telephone | 4 | 7 | 32 | 10.3 % |
| console-f09-utilisateurs a-2 · bureau-1440 | 38 | 50 | 51 | 4.07 % |
| console-f09-utilisateurs a-2 · bureau-1280 | 38 | 50 | 51 | 4.3 % |
| console-f09-utilisateurs a-3 · telephone | 4 | 7 | 26 | 6.92 % |
| console-f09-utilisateurs a-3 · bureau-1440 | 15 | 18 | 31 | 3.5 % |
| console-f09-utilisateurs a-3 · bureau-1280 | 15 | 18 | 31 | 3.77 % |

**Corrections de cette passe** : retour de la fiche à 13 px ; recherche de la liste à 44 px ; rangée de puces sans `py-2.5` au bureau.

**Écarts acceptés ou restants** :
- libellé du retour « Retour aux utilisateurs » (maquette : « Utilisateurs ») ; pas de raccourci « / » affiché dans la recherche ;
- données de dev : Awa sans verrou ni invitation, sessions et rattachements différents ;
- dialogues (écran 3 de la fiche) : voile et boîte — écart de brique `Dialog` ;
- aucune zone à contenu identique déclarée dans la fiche — AC-F4 sans mesure.

**Écarts de brique signalés** (même écart sur toutes les pages de la famille ; non corrigés ici — coque et briques sont à la passe de la famille 8) :
- `PageDeConsole` : `space-y-6` (21,6 px) entre l'en-tête et le contenu, contre `pt-5` (18 px) des maquettes ; au téléphone, l'en-tête de page (titre, sous-titre, actions) est rendu alors que les maquettes téléphone n'ont que la barre du haut.
- `Button` `sm` / `default` dans la console : 28,8 px, rayon 9 px, filet, 12,6 px, contre `BoutonConsole` (32 px, rayon 7,2 px, 13 px). Les pages de la famille le surchargent au cas par cas (`h-[2rem] px-3 text-ui`) là où cette passe l'a touché.
- `PuceDeFiltre` taille `sm` : 28,8 px contre 30 px.
- `DataTable` : cellules en `text-sm` (12,6 px) contre 13 px ; en-têtes 10,8 px, graisse 500, sans capitales ni interlettrage, contre 11 px, 600, capitales, 0,05 em (déjà motivé par TCK-2688 pour la casse).
- `StatusBadge` : 10,8 px et 21,6 px de haut contre la pastille de 12 px et 22 px.
- Icônes lucide : trait 1,5 partout contre 2 dans les maquettes.
- `Dialog` / `RecapitulatifDuGeste` : boîte centrée verticalement sur un voile flouté, contre la boîte posée à 64 px du haut sur un voile sans flou — d'où 79 à 91 % de pixels différents sur tout écran de dialogue (la boîte elle-même se compare par ses ancres).
- Barre d'onglets du téléphone (coque) : entrées et onglet actif différents de la maquette de la page (« Menu » actif au lieu de l'entrée de la famille).

Rapports (rideau, côte-à-côte, différence) : `takussan-web/.fidelite/TCK-3087/<page>/a-<écran>-<appareil>/` (non versionné).

AC-F2 et AC-F3 restent ouverts : les écarts de brique ci-dessus ne se corrigent pas dans la page, et les « absents » viennent pour l'essentiel des données de dev. AC-F4 ouvert : zone hors seuil ou non déclarée (voir ci-dessus). AC-F5 : le tableau ci-dessus.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 25 conformes · 20 écarts · 4,45 % (avant : 25 · 20 · 4,51 %) ; a-0 téléphone 0 conformes · 12 écarts · 15,45 % (avant : 0 · 12 · 15,48 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevés frais après la dernière modification de la page (outil `scripts/fidelite/fidelite.mjs`, fiche `TCK-3087.json` qui étend `TCK-3036.json`), téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9), contre les références gelées. Les écrans non listés ne sont pas reproductibles (motif plus bas).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones (≤ 0,5 %) |
|---|---|---|---|---|---|
| utilisateur a-0 · telephone | 0 | 18 | 8 · 30 | 19,73 | en-tête 6,4 |
| utilisateur a-0 · 1440 | 52 | 22 | 8 · 16 | 3,98 | rail 0,17 · colonne 0 |
| utilisateur a-0 · 1280 | 52 | 22 | 8 · 16 | 4,74 | rail 0,17 · colonne 0 |
| utilisateur a-1 · telephone | 0 | 18 | 8 · 34 | 82,42 | en-tête 99,25 |
| utilisateur a-1 · 1440 | 52 | 24 | 8 · 16 | 4,93 | rail 0,17 · colonne 0 |
| utilisateur a-1 · 1280 | 52 | 24 | 8 · 16 | 5,66 | rail 0,17 · colonne 0 |
| utilisateur a-2 · telephone | 0 | 18 | 8 · 44 | 57,67 | en-tête 99,25 |
| utilisateur a-2 · 1440 | 67 | 35 | 9 · 19 | 5,22 | rail 0,09 · colonne 0,04 |
| utilisateur a-2 · 1280 | 67 | 35 | 9 · 19 | 5,99 | rail 0,09 · colonne 0,04 |
| utilisateur a-3 · telephone | 0 | 18 | 8 · 44 | 57,67 | en-tête 99,25 |
| utilisateur a-3 · 1440 | 67 | 31 | 18 · 24 | 79,22 | rail 99,64 · colonne 99,71 |
| utilisateur a-3 · 1280 | 67 | 31 | 18 · 24 | 76,94 | rail 99,64 · colonne 99,71 |
| utilisateur a-4 · telephone | 0 | 17 | 9 · 36 | 15,83 | en-tête 6,4 |
| utilisateur a-4 · 1440 | 70 | 27 | 9 · 14 | 2,75 | rail 0,09 · colonne 0,03 |
| utilisateur a-4 · 1280 | 70 | 27 | 9 · 14 | 3,26 | rail 0,09 · colonne 0,03 |
| utilisateur a-5 · telephone | 0 | 14 | 12 · 39 | 18,51 | en-tête 6,4 |
| utilisateur a-5 · 1440 | 67 | 27 | 5 · 39 | 6,76 | rail 0,09 · colonne 0,03 |
| utilisateur a-5 · 1280 | 67 | 27 | 5 · 39 | 7,84 | rail 0,09 · colonne 0,03 |
| utilisateur a-6 · telephone | 0 | 16 | 10 · 32 | 15,45 | en-tête 6,4 |
| utilisateur a-6 · 1440 | 56 | 21 | 3 · 14 | 2,77 | rail 0,17 · colonne 0 |
| utilisateur a-6 · 1280 | 53 | 24 | 3 · 14 | 3,28 | rail 0,17 · colonne 0 |
| utilisateurs a-0 · telephone | 19 | 13 | 2 · 12 | 6,14 | en-tête 0,01 · onglets 2,82 |
| utilisateurs a-0 · 1440 | 53 | 7 | 20 · 14 | 2,56 | rail 0,17 · colonne 0 |
| utilisateurs a-0 · 1280 | 53 | 7 | 20 · 14 | 2,68 | rail 0,17 · colonne 0 |
| utilisateurs a-1 · telephone | 12 | 17 | 5 · 17 | 8,52 | en-tête 0,01 · onglets 8,79 |
| utilisateurs a-1 · 1440 | 68 | 27 | 9 · 16 | 2,4 | rail 0,09 · colonne 0,04 |
| utilisateurs a-1 · 1280 | 68 | 27 | 9 · 16 | 2,55 | rail 0,09 · colonne 0,04 |
| utilisateurs a-2 · telephone | 12 | 16 | 6 · 25 | 10,09 | en-tête 0,01 · onglets 8,79 |
| utilisateurs a-2 · 1440 | 68 | 60 | 35 · 13 | 4,56 | rail 0,09 · colonne 0,03 |
| utilisateurs a-2 · 1280 | 68 | 60 | 35 · 13 | 4,76 | rail 0,09 · colonne 0,03 |
| utilisateurs a-3 · telephone | 12 | 16 | 6 · 19 | 6,62 | en-tête 0,01 · onglets 8,79 |
| utilisateurs a-3 · 1440 | 41 | 19 | 6 · 24 | 3,14 | rail 2,93 · colonne 7,75 |
| utilisateurs a-3 · 1280 | 41 | 19 | 6 · 24 | 3,4 | rail 2,93 · colonne 7,75 |

**État semé** (même fenêtre) : « Awa Ndiaye » ajoutée et verrouillée par dix échecs sur SA ligne (`LoginLock::recordFailure`, verrou entretenu pendant les relevés puis la ligne retirée). Fiche, écrans 0 à 3, et liste, écran 1 (`?etat=locked`), relevés sur elle : bande « Verrouillée jusqu'à … » et « Débloquer » rendus comme la maquette.

**Défauts corrigés** (`user-detail.tsx`, `utilisateurs/ListeDesUtilisateurs.tsx`) : têtes de section « Dépannage », « Sessions », « Rattachements » en rangée de 48 px à filet, titre 15 px `leading-normal` ; onglets « Ce qu'elle a fait / Ce que l'équipe a fait » à 14 px (`text-onglet`) ; trait 2 des icônes (retour, `MoreHorizontal`, chevrons, gestes, sécurité, verrou, filtres) ; icônes d'état vide à 1,6 ; `text-xs` → `text-detail`.

**Écarts acceptés propres à la page** :
- **1 · Donnée** : sessions, activité, rattachements, téléphone non vérifié de la personne semée ; couleurs des icônes de sécurité de la liste (e-mail, téléphone, 2FA vérifiés ou non selon la ligne).
- **2 · Brique** : écran 3 (« Consulter » : dialogue), 77 à 79 % sous le voile de `ui/Dialog`.

**Ce qui reste** :
- Fiche au téléphone (0 conforme sur les sept écrans) : la maquette pose une carte clé/valeur compacte, des libellés de section en capitales et des boutons pleine largeur. Le produit empile la mise en page du bureau. Écrans 1 à 3 : la feuille des gestes à 57-82 %, zone « en-tête du téléphone » à 99 %. Refonte téléphone de `user-detail.tsx` non faite.
- Icône `Lock` de la pastille « Verrouillée » : `rgb(31,24,18)` contre l'ocre `rgb(138,84,16)` de la maquette (pastille de l'en-tête de détail, brique).
- Zones de coque hors seuil, signalées : « en-tête du téléphone » 6,4 % sur la fiche (écrans 0, 4, 5, 6) ; « barre d'onglets » 2,82 à 8,79 % sur la liste ; rail 2,93 % et colonne 7,75 % sur la liste, écran 3 (recherche sans résultat).

**Écarts acceptés, par catégorie (BRIEF-CLOTURE)** — communs à la famille 9 :
- **2 · Brique partagée** : `ui/Dialog` (voile, position, largeur ; rail et colonne à 97-99 % sous le voile de tout écran de dialogue ou de menu en feuille) ; filet transparent de `Button` (ADR-0142 §3 : `bordure 0 → 1` sur tous les boutons) ; pastille d'état 22/12 (ADR-0142, amendement) contre les pastilles de la maquette ; `X` de fermeture du dialogue 14,4 contre 18 px.
- **3 · Encre opaque** (TCK-658) : entrées de la colonne `rgba(31,24,17,0.8)` → `rgb(76,70,65)`, et tout texte atténué de la maquette rendu en `text-encre-douce` / `text-muted-foreground`.
- **5 · Appariement de l'outil** : la cellule de table de la maquette (`td`, 40 px, sans fond) appariée à la pastille du produit (`hauteur 40 → 22`, `fond`, `rayon`, `marges`) ; les libellés de menu appariés à la largeur de la feuille (`largeur 269,2 → ~110 px`).

**Écarts de brique signalés, non corrigés ici** (fichiers interdits sans accord) :
- `PageDeConsole` : au téléphone, la tête de page (titre, sous-titre, actions) est rendue alors que la maquette n'a que la barre du haut. D'où un décalage d'environ 99 px de tout le contenu, et la quasi-totalité des écarts et absents au téléphone.
- `DebouncedSearchInput` : loupe 18 px trait 1,5 contre 15 px trait 1,75.
- `DataTable` : en-têtes 23,7 px de haut contre 36 px.
- `PuceDeFiltre` : 28,8 contre 30 px, interligne 18,6 contre 19,5 px.
- `ui/DropdownMenu` : entrées 12,6 contre 13 px, interligne 18 contre 19,5 px.
- `EmptyState` : description repliée sur deux lignes, sur une largeur différente.
- En-tête de détail : « Retour aux … » contre le fil « … » de la maquette (coque).

Rapports : `takussan-web/.fidelite/CLO09/TCK-3087/` (non versionné).

AC-F2 et AC-F3 restent ouverts : refonte téléphone de la fiche non faite. AC-F4 ouvert : « en-tête du téléphone » à 6,4 % (fiche), « barre d'onglets » jusqu'à 8,79 % (liste), rail 2,93 % et colonne 7,75 % (liste, écran 3).

#### Passe 09b (2026-12-04) — refonte du téléphone d'après `console-f09-utilisateur`

**Décision de la session** : on refait la fiche au téléphone et on déclare `DeclarerEnTete forme="detail"` (« ← Awa Ndiaye », repli `/super-admin/users`). La page au téléphone (`FicheDuTelephone`) contient :
- la ligne « qui » en `text-corps`, le « ⋯ » dans la ligne, et les pastilles d'état ;
- la carte compacte Téléphone · E-mail · Sécurité · Vue, avec les clés `superAdmin.personnes.fiche.carte.*` (`wo` = texte français) ;
- « Dépannage » en boutons pleine largeur de 44 px, « Débloquer » en bouton principal ;
- « Ce qu'elle a fait » et « Ce que l'équipe a fait », en cartes à lignes empilées ;
- puis les sessions et les profils.

Test front : « Fidélité (clôture du 2026-12-04) — téléphone ». Il vérifie la déclaration, la carte et « Débloquer ». L'ablation (`forme="liste"`) le remet au rouge.

Le relevé a-0 porte sur Awa Ndiaye, semée et verrouillée. Le semis a été annulé.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones (≤ 0,5 %) |
|---|---|---|---|---|---|
| utilisateur a-0 · telephone | 16 | 7 | 3 · 13 | 8,79 | en-tête 0,01 |
| utilisateur a-1 · telephone | 16 | 7 | 3 · 17 | 82,16 | en-tête 97,37 |
| utilisateur a-2 · telephone | 16 | 7 | 3 · 22 | 57,45 | en-tête 97,37 |
| utilisateur a-3 · telephone | 16 | 7 | 3 · 22 | 57,45 | en-tête 97,37 |
| utilisateur a-4 · telephone | 11 | 11 | 4 · 12 | 14,3 | en-tête 5,48 |
| utilisateur a-5 · telephone | 4 | 14 | 8 · 19 | 20,56 | en-tête 4,61 |

L'en-tête de a-0 au téléphone passe de 6,4 à 0,01 %, et les conformes de 11 à 16.

**Écarts acceptés** :
- (1) Données. Le téléphone non vérifié, l'activité vide et « Cliente · aucune agence » viennent de la personne semée.
- (2) Brique. Le bord des boutons et l'« en-tête du téléphone » de a-4 et a-5 (5,48 et 4,61 %, zone de la coque) sont signalés.
- (5) Outil. Le rapprochement de `lucide-x`.
- a-1 à a-3 : feuille « ⋯ » ouverte, voile à 97 %.

**AC-F** : inchangés. AC-F2 et AC-F3 restent ouverts, avec les écarts expliqués ci-dessus. AC-F4 reste ouvert (zone de la coque).

#### En-tête de détail au téléphone (clôture du 2026-12-04, suite)

Vérifié : `/super-admin/users/[id]` n'a qu'un composant (`UserDetailPage`), et sa branche téléphone déclare déjà `DeclarerEnTete forme="detail"` (bc5f1a01b). Aucune route n'oublie la déclaration. Rapports : `takussan-web/.fidelite/DETAIL2/` (non versionné). Relevés du 2026-12-04, téléphone 390 × 844, `--attente 2500`, contre les références gelées.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels | en-tête du téléphone |
|---|---|---|---|---|---|
| fiche a-0 · téléphone (support, Awa Ndiaye) | 10 | 10 | 6 · 15 | 14,12 | **0,01** |
| fiche a-4 · téléphone (/users/2) | 11 | 11 | 4 · 12 | 14,36 | 5,48 |
| fiche a-5 · téléphone (/users/179) | 4 | 14 | 8 · 19 | 20,57 | 4,61 |

- a-4 et a-5 : **1 · Donnée**, et non un écart de la coque comme l'écrivait le bloc précédent — la maquette dessine « Awa Ndiaye » sur les sept écrans ; le produit nomme la personne ouverte (« Admin Dakar Immo », « Support Audit »). Flèche, recherche et « ⋯ » aux mêmes coordonnées ; a-0, où le nom coïncide, est à 0,01 %.
- Signalé (coque) : le titre de la barre est un `span`, la maquette un `h1`.

AC-F2, F3, F4 : inchangés (non cochés) — les restes du bloc précédent (liste : barre d'onglets, rail et colonne à l'écran 3) tiennent.

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-0 · bureau-1440 : 20 → 6 écarts, 4,51 → 2,56 % ; a-0 · bureau-1440 : 20 → 14 écarts, 4,51 → 3,94 % ; a-0 · telephone : 12 → 13 écarts, 15,48 → 5,73 % ; a-0 · telephone : 12 → 10 écarts, 15,48 → 14,09 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Résorbés : 64 écarts sur la liste (bureau, 20 → 6) et 79 au téléphone (15,48 → 5,73 %) — rangée d'onglets, table, trait des icônes. Apparus : couleur du texte de la colonne (catégorie 3, encre opaque). Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (f09-utilisateur a-0) rail 0,17 %, colonne 0,0 % ; téléphone (f09-utilisateur a-0) en-tête du téléphone 0,01 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3087-*`. Le menu des gestes, au bureau, passe à 13 px avec un interligne de 19,5 et une surbrillance `primary/6`, comme dans la maquette (`DropdownMenu` sous la console). Ces valeurs ont été mesurées au navigateur.
