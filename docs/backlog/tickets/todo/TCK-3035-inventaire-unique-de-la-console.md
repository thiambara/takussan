---
id: TCK-3035
title: "Console : un inventaire unique familles → pages, chaque entrée avec son geste, gardé par un recensement des pages"
status: todo
phase: P1
family: front
estimate: M
wave: 101
created: 2026-12-03
updated: 2026-12-03
depends_on: []
blocks: [TCK-3036, TCK-3037]
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
tags: [front, console, super-admin, navigation, gestes, garde, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Chaque page de la console est rangée une fois, dans une des six familles, avec le geste qu'elle exige, si bien que la colonne, le rail, « Aller à », les onglets du téléphone et l'accueil disent la même chose et qu'aucun d'eux ne peut tendre un lien vers une page fermée ([ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) §§ 1, 2, 4 et « Application »).

## Contrat de données

Aucun changement d'API. Les gestes de l'opérateur restent lus par `fetchPlatformAbilities` (`GET /api/admin/me/abilities`) et `usePlatformAbilities()` ; la matrice niveau → gestes n'est **jamais** recopiée (ADR-0047 § 2).

**Re-mesurer avant d'implémenter** (relevé du 2026-12-03) : il y a **50** `page.tsx` sous `src/app/(super-admin)/super-admin/` (l'audit en comptait 49 ; `web-vitals`, TCK-3025, est venu depuis). `NAV_GROUPS` (`SuperAdminSidebar.tsx:102`) porte 33 entrées, `ability` y est facultative, et `can(undefined)` vaut « `super_admin` seul » (`PlatformAbilitiesProvider`).

**L'inventaire** (un module, la seule source) : familles → entrées → pages. Une **entrée** a un `href`, une clé de libellé, une icône, un **geste obligatoire** (une valeur de `PLATFORM_ABILITIES`, ou la sentinelle explicite `'super_admin'`), un compteur facultatif (clé de file), et ses **onglets** (pages sœurs atteintes par `SousNavigation`, TCK-3037), chacun avec son propre geste. Toute page sous `app/(super-admin)/super-admin/` appartient à une entrée (motif de route, `[id]` compris) avec son geste, ou est déclarée **redirection**.

| Famille | Entrée (libellé) | Pages (routes sous `/super-admin`) | Geste |
|---|---|---|---|
| Accueil | Accueil | `/` | `platform.console.access` |
| Accueil | Alertes | `/alerts` | `'super_admin'` **jusqu'à TCK-3039**, puis `platform.health.view` |
| Accueil | Rapports | onglets `/reports` · `/web-vitals` (« Vitesse du site ») | `platform.reports.view` |
| Comptes | Agences | `/agencies`, `/agencies/[id]` | `platform.agencies.view` |
| Comptes | Passages en agence | `/agency-upgrade-requests`, `…/[id]` | `'super_admin'` |
| Comptes | KYC | `/kyc` | `platform.kyc.view` |
| Comptes | Utilisateurs | `/users`, `/users/[id]` | `platform.users.view` |
| Comptes | Opérateurs | `/super-admins` | `platform.operators.manage` |
| Comptes | Demandes de droits | `/privacy-requests` | `'super_admin'` |
| Argent | Paiements | `/payments` | `'super_admin'` |
| Argent | Reversements | `/payouts` | `'super_admin'` |
| Argent | Abonnements | `/plans` | `'super_admin'` |
| Argent | Crédits | `/credits`, `/credits/[agencyId]` | `'super_admin'` |
| Argent | Mise en avant | onglets `/boosts` · `/boosts/catalogue` · `/boosts/stats` · `/boosts/agences` | `'super_admin'` |
| Confiance | Modération | `/moderation` | `platform.moderation.view` |
| Confiance | Biens | `/properties` | `'super_admin'` |
| Confiance | Référentiels | onglets `/tags` (« Équipements et tags ») · `/geo` (« Quartiers ») · `/tags/proposals` (« Propositions ») · `/enums` (« Valeurs métier ») | `'super_admin'` |
| Confiance | Annonces | `/announcements` | `'super_admin'` |
| Confiance | Modèles de notification | `/templates` | `'super_admin'` |
| Radar | Annonces | `/radar`, `/radar/[id]` | `platform.radar.operate` |
| Radar | Annonceurs | `/radar/advertisers`, `…/[id]` ; `…/[id]/publish` | `platform.radar.operate` ; la page de publication : `platform.radar.publish` |
| Radar | Cibles | `/radar/targets`, `…/[id]`, `…/revisions` | `platform.radar.operate` |
| Radar | Collecte | `/radar/collecte` | `platform.radar.operate` |
| Radar | Observatoire | `/radar/observatory` | `platform.radar.operate` |
| Plateforme | Santé | onglets `/system/health` (« État », `platform.health.view`) · `/system/jobs` (« Tâches en échec », `'super_admin'`) · `/system/scheduler` (« Planificateur », `platform.health.view`) | `platform.health.view` |
| Plateforme | Maintenance | `/system/maintenance` | `'super_admin'` |
| Plateforme | Paramètres | onglets `/settings` (« Plateforme », `platform.settings.manage`) · `/feature-flags` (« Fonctions activables », `'super_admin'`) · `/integrations` (« Intégrations », `'super_admin'`) | `platform.settings.manage` |
| Plateforme | Intelligence artificielle | `/ai` | `platform.ai.view` |
| Plateforme | Journal d'audit | `/audit` | `'super_admin'` |
| — | *(redirection)* | `/system` → `/system/health` | — |

Les gestes ci-dessus sont ceux des routes d'API que chaque page lit (relevé de `routes/api/admin.php` et `admin-radar.php`, 2026-12-03) ; **une ligne qui diffère de sa route à la re-mesure se corrige sur la route**, et la différence s'écrit dans les notes. Ce que voit chaque niveau en découle (ADR-0142, tableau de l'audit) : `viewer` → Accueil (Accueil, Rapports), Comptes (Agences), Plateforme (Santé : État, Planificateur) ; `support` → + Utilisateurs, Modération, les cinq entrées du Radar ; `super_admin` → tout. Une famille vide disparaît.

**Les redirections — règle retenue.** Les onglets se font **par route** (TCK-3037) : toute URL existante garde sa place et reste partageable. Seule redirige une page qui **disparaît** : `/super-admin/system` (index de quatre liens) → `/super-admin/system/health`, chaîne de requête conservée. Aucune autre URL de la console ne change dans ce ticket ; les familles 9 à 13 ajouteront ici leurs propres redirections si elles déplacent une page (l'onglet « Conversations » de la modération, par exemple, est à elles).

## Direction UX / Artistique

**Aucun changement visuel attendu, ou presque** : la colonne actuelle (`SuperAdminSidebar`, sombre) se nourrit de l'inventaire. Ses titres de groupe deviennent les six familles, dans leur ordre ; les onglets (Santé, Paramètres, Référentiels, Rapports, Mise en avant) restent rendus comme enfants indentés tant que la coque de TCK-3036 n'est pas là. C'est le seul écart visible : titres, ordre et regroupement des entrées. Libellés en français (« Passages en agence », « Opérateurs », « Tâches en échec », « Modèles de notification », « Fonctions activables », « Valeurs métier », « Journal d'audit », « Rapports », « Vitesse du site »), clés `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement sans objet ici.

## Contraintes strictes (métier)

- **Le geste avant le lien** (ADR-0142 § 2) : une entrée ou un onglet sans geste ne compile pas (type) et rougit au recensement ; la sentinelle `'super_admin'` est explicite, jamais une absence.
- **« Alertes » reste au `super_admin` jusqu'à TCK-3039** : la page actuelle lit les règles (réservées) et afficherait un refus à `viewer` et `support`. TCK-3039 change le geste dans l'inventaire.
- **Pas de régression** : pastilles de file de la colonne (`useNavBadge`, KYC, passages, modération, tâches en échec ; rafraîchies à 60 s, invalidées par les écrans de décision, TCK-268/360) ; état actif préfixe (`isActiveHref`, `SUPER_ADMIN_EXACT_ROOTS`) ; filtrage par `navigationPour(can)` ; lien d'évitement ; tiroir du téléphone ; anneaux de focus mesurés (TCK-359).
- `GlobalSearch`, `ConsoleQueues`, `SystemMetricsGrid` ne changent pas ici : ils liront l'inventaire dans TCK-3036 et TCK-3038.

## Delta à produire

- [ ] Le module d'inventaire (familles, entrées, onglets, pages, gestes, compteurs) et ses fonctions de lecture : par niveau (`can`), entrée et famille d'une route, geste d'une route, onglets d'une entrée.
- [ ] `SuperAdminSidebar` réécrit sur l'inventaire ; `NAV_GROUPS` et `navigationPour` retirés (ou réduits à une projection de l'inventaire, sans liste propre).
- [ ] `system/page.tsx` remplacé par une redirection serveur vers `/super-admin/system/health` (chaîne de requête conservée).
- [ ] **Garde de recensement** (test) : parcourt les `page.tsx` sous `src/app/(super-admin)/super-admin/` et l'inventaire ; rougit si une page n'est rangée nulle part, si une entrée ou un onglet n'a pas de geste, si une route de l'inventaire ne correspond à aucune page, ou si une page de redirection rend autre chose qu'une redirection.
- [ ] Les quatre tests de colonne réécrits sur l'inventaire (`SuperAdminSidebar.test.tsx`, `.niveaux`, `.parametres`, `.propositions`) — remplacer, ne pas empiler (ADR-0140) ; harnais `rendre` / `doublerLApi()` (TCK-3010).
- [ ] Clés i18n des familles et des libellés renommés.

## Critères d'acceptation

- [ ] AC1 — **Recensement** : la garde est verte sur l'arbre livré ; ajouter un `page.tsx` vide sous `super-admin/exemple/` la fait rougir en nommant la route ; retirer le geste d'une entrée la fait rougir (ablation, les deux, écrites dans la PR).
- [ ] AC2 — Rendue pour `viewer`, la colonne montre exactement les familles Accueil, Comptes, Plateforme et les entrées Accueil, Rapports, Agences, Santé (État, Planificateur) ; pour `support`, en plus Utilisateurs, Modération et les cinq entrées du Radar ; pour `super_admin`, toutes. Chaque `href` rendu pour un niveau a un geste que ce niveau porte (assertion dérivée de l'inventaire, pas d'un nombre écrit à la main).
- [ ] AC3 — Pour `viewer`, aucune requête de compteur réservé ne part (KYC, passages, tâches en échec) : vérifié par `doublerLApi()` après `await api.auRepos()`. Ablation : rendre une pastille sans son geste → rouge.
- [ ] AC4 — `GET /super-admin/system?x=1` répond par une redirection vers `/super-admin/system/health?x=1` ; aucune page n'affiche plus l'index des quatre liens.
- [ ] AC5 — « Alertes » est absente de la colonne de `viewer` et de `support`.
- [ ] AC6 — À 1440 et à 390, relevé avant/après de `/super-admin/agencies` en `super_admin` : seuls les titres de groupe, leur ordre et le rang des entrées diffèrent.

## Hors périmètre

- La coque neuve (rail, colonne claire, onglets du téléphone, « Aller à ») : TCK-3036.
- `SousNavigation` et les onglets rendus en tête de page : TCK-3037.
- Les compteurs neufs (paiements, reversements, droits, propositions, alertes) : TCK-3038, TCK-3039.
- Tout déplacement d'URL des familles 9 à 13.

## Notes d'implémentation

_(à remplir par implementing-specs)_
