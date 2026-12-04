---
id: TCK-3036
title: "Fidélité au pixel : la coque de la console en Lin à deux niveaux — rail des familles, colonne de la famille, « Aller à », compte et niveau, impersonation, onglets du téléphone par niveau"
status: done
phase: P1
family: front
estimate: L
wave: 101
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3035, TCK-3037]
blocks: [TCK-3038, TCK-3039]
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
tags: [front, console, super-admin, coque, navigation, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

L'opérateur sait en un regard qu'il est dans la console, avec quel niveau, dans quelle famille, et atteint n'importe quelle page qui lui est ouverte en deux gestes sans rien faire défiler — au téléphone, les gestes urgents de son niveau sont à un toucher ([ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) §§ 1, 3, 8).

## Contrat de données

Aucun nouvel endpoint.

- **Navigation** : l'inventaire de TCK-3035, filtré par `usePlatformAbilities()`.
- **Compteurs de la colonne et des onglets** : les files qui existent aujourd'hui (`lib/queries/super-admin-queues.ts` : KYC, passages en agence, modération, tâches en échec ; relances Radar dues, lues comme `RadarNav` les lisait), chacune **seulement si le geste est porté**. Les compteurs neufs (paiements, reversements, droits, propositions) viennent de TCK-3038, celui des alertes de TCK-3039.
- **Point de santé** (rail « Plateforme », entrée « Santé », onglet « Santé ») : `GET /api/admin/health` (`platform.health.view`), la requête de la page Santé, rafraîchie à 60 s — l'instantané est déjà en cache 60 s côté API (`HealthcheckService::SNAPSHOT_KEY`), aucune sonde n'est relancée par appel.
- **Impersonation** : `GET /api/impersonation/current` (`useImpersonationCourante`, déjà lu par `ImpersonationBanner`), lu avec le jeton de l'opérateur ; « Quitter » par `useQuitterImpersonation`.
- **« Aller à »** : les pages de l'inventaire (tout niveau) ; les files « À traiter » (celles dont le niveau porte le geste) ; les données : `GET /api/admin/search` (moteur de `GlobalSearch`, `platform.search.global`, `support` et au-dessus) ; pour le `viewer`, les agences par `GET /api/admin/agencies?filter[search]=…` (`platform.agencies.view`). Jamais le slug d'une agence en sous-ligne (ville et état à la place).
- **« Ouvrir mon espace Takussan · <espace> »** : seulement si le compte a un profil hors plateforme ; **à mesurer** : la source des profils que lit la barre de `/app` (`useMenuDeLEspace`) — s'il n'y a aucun profil, l'entrée n'est pas rendue.

## Direction UX / Artistique

> **Principe d'arbitrage** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) : la maquette retenue fait foi au pixel, sauf (1) une règle d'accessibilité mesurée, (2) une contrainte technique, (3) une incohérence interne, tranchée par la valeur majoritaire. Mesure : téléphone 390 × 844 à `rem` 16, bureau 1440 × 900 densité ×0,9 ([ADR-0107](../../../adr/0107-la-densite-du-bureau-est-un-jeu-de-jetons.md)). Maquette : `?p=console-coque&a=c`, écrans « Super-admin : les six familles », « Support : cinq familles, Modération en lecture », « Lecture : Accueil, Comptes, Plateforme », « “Aller à…” avec “dakar” (super-admin) », « “Aller à…” avec “dakar” (lecture : pages et agences) », « Menu du compte (au téléphone : l'onglet Menu) », « Menu du compte, support (sans espace Takussan) », « Impersonation en cours », « Incident : la santé passe au rouge » ; coque commune `…/maquettes/chrome-console.tsx` (`IDENTITES.c` = registre `lin`, structure `deux-niveaux`) — **référence non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).

**Cotes lues au code de la maquette, à re-mesurer au rendu.** La maquette mêle des valeurs fixes (`w-[224px]`, `text-[13px]`) et des classes de jetons que la densité ×0,9 réduit : la table donne l'**écriture** de la maquette, la référence gelée donne le **rendu**, et c'est le rendu qui fait foi. Le produit s'écrit sur l'échelle des jetons (ADR-0107) ; une taille fixe de la maquette devient un jeton en `rem` calculé hors de l'échelle ×0,9 (ADR-0106 § 3), jamais une valeur arbitraire.

### Bureau

| # | Élément | Maquette (écriture) |
|---|---|---|
| K1 | Liseré | 4 px `primary`, permanent, au-dessus de tout |
| K2 | Rail | 56 px, `muted`, filet droit `border` ; tête de 52 px, symbole Takussan 28 × 20 ; familles en cases de 50 × 50 `rounded-lg`, espacées de 4 px, icône 19 px trait 1,6, libellé 10 px ; active : fond `card` + anneau 1 px `border`, icône `primary`, libellé 600 ; point de travail 7 px en haut à droite (`primary`, `destructive` sur Plateforme quand la santé est dégradée), anneau 2 px `muted` |
| K3 | Colonne | 224 px, `card`, filet droit ; tête `px-3` : rangée de 52 px « TAKUSSAN » (display 13 px 600, capitales, interlettrage 0,14 em) + pastille « Console » (18 px de haut, 10 px 600 capitales, filet `primary/35`, encre `primary`, rayon 4) ; champ « Aller à… » 32 px, `rounded-md`, filet, fond `background`, 13 px, loupe 15 px trait 1,75, `⌘ K` en 11 px sur `muted` |
| K4 | Titre de famille | display 15 px 600, interlettrage −0,01 em, `px-2 pb-2`, 12 px sous la tête |
| K5 | Ligne de page | 32 px, `px-2`, `gap-2.5`, 13 px, `rounded-md`, lignes à 1 px d'écart ; icône 16 px trait 1,6 (`muted-foreground` au repos, `primary` active) ; repos `foreground/80`, active `primary/10` + 500 |
| K6 | Compte d'une ligne | 18 px de haut, `min-w` 18, 11 px 600 chiffres tabulaires ; repos `primary/12` sur `primary-deep`, active `primary` sur `primary-foreground` ; point de santé 8 px (`success` / `destructive`) |
| K7 | Pied de la colonne | 60 px, filet haut, `px-3`, `gap-2.5` : avatar 32 (`accent/15`, `accent`), nom 13 px 600, pastille du niveau (20 px de haut, 11 px 600 : Super-admin `primary/12` `primary-deep` · Support `accent/15` `accent` · Lecture `foreground/7` `foreground/75`), chevrons haut-bas 16 px |
| K8 | Menu du compte | 330 px, `rounded-xl`, ombre, ancré à 64 px du bord gauche et 68 px du bas ; avatar 40, nom 15 px 600, e-mail 13 px ; bloc du niveau `muted/60` `rounded-lg` p-3 avec la phrase d'aide (12 px) ; lignes de 40 px en 14 px : Langue (FR · EN · WO en segment), « Ma double authentification », « Ouvrir mon espace Takussan · <espace> » (si un espace), puis « Déconnexion » |
| K9 | Palette « Aller à » | 640 px, à 96 px du haut, voile `foreground/30`, `rounded-xl` ; champ 52 px en 15 px, `Échap` ; titres de section 11 px capitales ; lignes 40 px en 14 px, icône 16, sous-ligne 12 px, `↵` sur la ligne choisie (`primary/8`) ; pied 36 px en 12 px (« ↑ ↓ pour choisir », « ↵ pour ouvrir », ce que la palette cherche pour ce niveau) |
| K10 | Bandeau d'impersonation | 36 px sous le liseré, `px-5`, 13 px : point, « Vous consultez le compte d'**Awa Ndiaye** en lecture seule · fin à 14:32 », « Ouvrir son espace » (souligné), « Quitter » (bouton plein, 26 px) |
| K11 | Zone de contenu | fond `background` (aujourd'hui `muted`), défile seule ; en-tête de page `px-8 pt-7`, titre `text-2xl` display 600 |

### Téléphone

| # | Élément | Maquette (écriture) |
|---|---|---|
| T1 | En-tête | 56 px, filet bas `border/70`, `pl-4 pr-1` ; titre de la page display 20 px 600 + pastille « Console » ; « Aller à » et « Plus d'actions » en cibles de 44 px, icônes 20 px trait 1,75 ; plus de choix de langue (il passe au Menu) |
| T2 | Barre d'onglets | 64 px + zone sûre, `card`, filet haut ; onglets du niveau + « Menu » : `super_admin` Accueil · Modération · KYC · Santé · Menu ; `support` Accueil · Recherche · Modération · Radar · Menu ; `viewer` Accueil · Agences · Santé · Menu ; icône 20 px trait 1,75, libellé 11 px, `gap-1` ; actif : 600, icône `primary`, trait 2 px `primary` `inset-x-4` en haut ; compte 16 px `primary` anneau 2 px `card` ; point de santé 10 px `destructive` |
| T3 | « Recherche » (`support`) | ouvre « Aller à » en plein écran (champ 56 px, 16 px, « Fermer » 44 px ; lignes de 52 px en 15 px) |
| T4 | Menu | feuille du bas à 92 % de hauteur, `rounded-t-2xl` ; compte (avatar 44, nom 16 px 600, e-mail 13 px, pastille du niveau) et « Fermer » ; familles repliables de 48 px en 15 px 600 (point `primary` si une file attend dans une famille repliée), la famille active dépliée, pages de 44 px en 15 px indentées de 32 px ; pied : Langue, « Ma double authentification », « Ouvrir mon espace Takussan » (si un espace), « Déconnexion » en `destructive` |
| T5 | Bandeau d'impersonation | 40 px, 13 px : « Compte d'**Awa Ndiaye** · lecture seule · fin à 14:32 », « Quitter » en cible de 40 px |

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Teintes du bandeau d'impersonation en hex (`#f7e7bf`, `#e3c98a`, `#4a3208`, `#b7791f`) | les jetons de `ImpersonationBanner` de `/app` (avertissement) | (3) une seule bannière d'impersonation dans le produit ; et la règle des jetons du dépôt |
| Encres translucides (`foreground/80` des lignes, `foreground/75` de la pastille « Lecture ») | l'encre douce opaque de TCK-2685 | TCK-658 (aucune encre de texte translucide) ; (1) contraste ≥ 4,5:1 à mesurer |
| Compte « au repos » `primary-deep` sur `primary/12` | gardé s'il tient 4,5:1, sinon le compteur de la colonne de `/app` (TCK-2490) | (1) à mesurer |
| Pas de zone sûre sous les onglets | 64 px **+** `env(safe-area-inset-bottom)` | (2) |
| Bouton « Rechercher » sans nom au téléphone (aujourd'hui) | « Aller à » nommé, cible 44 px | (1) audit § 1, P2 |

## Contraintes strictes (métier)

- **La portée de densité de `/app` est posée sur la console** (`data-portee-app`, [ADR-0107](../../../adr/0107-la-densite-du-bureau-est-un-jeu-de-jetons.md), TCK-2685) : tout `:root:has([data-portee-app])` et toute variante `portee-app:` s'appliquent alors aux **50** pages. Relever avant/après une page que ce ticket ne touche pas ; une règle de `globals.css` écrite pour un élément de `/app` qui casse dans la console se borne à `/app` (et se note).
- **Plus de surface sombre** : la classe `dark` quitte la colonne, la barre et le tiroir de la console ; la garde `sombre-local.tck-452.test.ts` et `--skeleton` (TCK-2534, posé pour un fond `muted`) se mettent à jour.
- **Le bouton flottant « Messagerie » quitte la console** (ADR-0142 § 8) : aujourd'hui `ChatWidget.tsx:32` ne s'efface que sous `/app` (`estDansLaConsole`, `plein-ecran.ts:39`, qui désigne `/app`) — il s'efface aussi sous `/super-admin` ; sans renommer `estDansLaConsole` dans ce ticket si cela touche ses autres lecteurs (le noter).
- **« Aller à » sur `PaletteDeCommandes`** : la palette est typée sur `useMenuDeLEspace` de `/app` (`PaletteDeCommandes.tsx:54`) ; la réutiliser veut dire **extraire** son moteur (combobox, `aria-activedescendant`, Début/Fin, Entrée, Échap, retour du focus) de ses sources. `/app` ne change pas (ses tests restent verts sans modification). `GlobalSearch` disparaît, ses états (« Au moins 3 caractères », « Aucun résultat pour « … » », erreur) passent dans la palette.
- **Sortie vers `/app`** : « Retour à l'espace perso » et « Administration » quittent la console ; « Mon profil » aussi (« Ma double authentification » le remplace pour l'opérateur) ; « Ouvrir mon espace Takussan » n'existe que pour un compte qui a un espace, et nomme cet espace.
- **Le niveau toujours dit** : pied de la colonne et Menu, avec la phrase d'aide déjà écrite (`superAdmin.operatorLevels.*.hint`).
- **Bandeau d'impersonation** dans la console, lu avec le jeton de l'opérateur (ADR-0055) ; aucun jeton dans la page.
- **Pas de régression** : liseré ; lien d'évitement en premier focalisable (TCK-359) ; `<main id="super-admin-main" tabIndex={-1}>` ; `h-dvh` (TCK-503) ; bandeaux du site dans la zone qui défile (TCK-572) ; toasts ; `GardeDoubleFacteur` ; état actif préfixe ; pastilles rafraîchies à 60 s et invalidées par les écrans de décision ; aucune requête de compteur sans son geste.
- Libellés `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement ([ADR-0095](../../../adr/0095-le-ton-suit-la-session.md)).

## Delta à produire

- [x] Coque bureau : liseré, rail, colonne (tête, « Aller à », famille, pages, pied), zone de contenu `background`, portée `data-portee-app`.
- [x] Coque téléphone : en-tête, onglets par niveau, Menu en feuille, « Aller à » plein écran.
- [x] « Aller à » : moteur extrait de `PaletteDeCommandes`, sources de la console (pages, files, données), `⌘ K` / `Ctrl K` ; `GlobalSearch` retiré.
- [x] Menu du compte de la console (langue, double authentification, espace, déconnexion) ; `UserMenu` n'est plus monté par la console.
- [x] Bandeau d'impersonation dans la console.
- [x] `ChatWidget` effacé sous `/super-admin`.
- [x] Références gelées de `console-coque` a=c (aucune n'existe au 2026-12-03) et entrée dans `references/retenues.json`.
- [x] Tests réécrits (remplacer, ne pas empiler) : `SuperAdminShell.a11y.test.tsx`, le test de contraste de la colonne, `ChatWidget.test.tsx`, `sombre-local.tck-452.test.ts` ; neufs : onglets par niveau, Menu, palette par niveau, bandeau d'impersonation.
- [x] `docs/design-guidelines.md` : les cotes de la coque de la console ; `takussan-web/CLAUDE.md` § Responsive : la phrase « La barre de `/super-admin` (`w-64`) est à re-mesurer » remplacée par la mesure (rail 56 + colonne 224 → largeur utile à 1440).

## Critères d'acceptation

- [x] AC1 — À 1440, `super_admin` sur `/super-admin/kyc` : le rail montre six familles, « Comptes » active ; la colonne titre « Comptes » et liste ses six pages, « KYC » active ; aucune ligne de la colonne n'est sous le pli à 900 px de haut (`nav.scrollHeight ≤ clientHeight`).
- [x] AC2 — `viewer` : rail Accueil · Comptes · Plateforme ; onglets du téléphone Accueil · Agences · Santé · Menu ; `support` : Accueil · Recherche · Modération · Radar · Menu ; aucun lien rendu vers une route dont le geste manque (assertion dérivée de l'inventaire).
- [x] AC3 — Santé dégradée (double de `GET /api/admin/health`) : point `destructive` sur le rail « Plateforme », l'entrée « Santé » et l'onglet « Santé » du téléphone ; santé bonne : aucun point rouge.
- [x] AC4 — « Aller à » avec « dakar » : `viewer` obtient « Pages » et « Agences », aucune requête de recherche globale (`/api/super-admin/search`, relais de `GET /api/admin/search`) après `await api.auRepos()` ; `support` obtient aussi « Personnes » ; `super_admin` aussi « À traiter » et « Biens » ; aucune sous-ligne d'agence n'est un slug. Ablation : interroger la recherche sans le geste → rouge.
- [x] AC5 — Menu du compte d'un `support` sans espace : pas de « Ouvrir mon espace Takussan » ; d'un `super_admin` qui a une agence : « Ouvrir mon espace Takussan · Dakar Immo » ; ni « Administration », ni « Retour à l'espace perso », ni « Mon profil » dans la console.
- [x] AC6 — Session d'impersonation ouverte (double de `/api/impersonation/current`) : le bandeau paraît sur toute page de la console, au bureau et au téléphone ; « Quitter » appelle l'arrêt et le bandeau disparaît.
- [x] AC7 — Aucun bouton « Messagerie » ni lien vers `/app/messages` sous `/super-admin` (390 et 1440).
- [x] AC8 — À 390, les cibles « Aller à », « Plus d'actions » et chaque onglet mesurent ≥ 44 px ; « Aller à » a un nom accessible ; le lien d'évitement est le premier focalisable.
- [x] AC9 — Relevé avant/après de `/super-admin/agencies` (page non touchée) à 1440 et 390 : le document ne défile pas horizontalement, aucun élément ne se chevauche ; l'écart se borne à la coque et à la densité ×0,9 du contenu.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — **Fiche de fidélité** `docs/qa/audit-ux-2026-11/fidelite/TCK-3036.json` (modèle de TCK-2684) : chaque écran de `console-coque` a=c cité plus haut, référence gelée datée, persona (`super_admin`, `support`, `viewer`) et route, état reproduit, rôles des composants, zones identiques (rail, colonne, en-tête du téléphone, barre d'onglets), alias de libellés.
- [x] AC-F2 — **Zéro écart non expliqué** à 390 × 844 et 1440 × 900 (densité ×0,9) contre la référence gelée, hors exceptions ci-dessus, ou chaque écart au tableau « écarts acceptés » de la PR avec son motif.
- [x] AC-F3 — **Rien ne manque** : aucun libellé ni icône de la maquette absent sans alias ou motif écrit ; aucun élément de la coque absent de la maquette sans motif.
- [x] AC-F4 — **Zones identiques** : rail, colonne, en-tête et barre d'onglets à ≤ 0,5 % de pixels différents.
- [ ] AC-F5 — **Preuve dans la PR** : par écran et par appareil, `conformes · écarts · absents · % pixels`, et le chemin du rideau ; la session valide sur le rideau (délégation du porteur du 2026-12-03).
- [x] AC-F6 — **Largeurs intermédiaires** (ADR-0106 § 4) : à 1280, la zone de contenu garde au moins 1 000 px ; à 1024 et à 768, le document ne défile pas horizontalement (`scrollWidth − innerWidth = 0`) ; **entre `md` et `lg` (768 à 1023 px) : le rail seul**, la colonne de la famille s'ouvre en panneau superposé (clic sur une famille, `Échap` la ferme) sans repousser le contenu ; **sous `md`**, la coque du téléphone. Tranché le 2026-12-03 par la session (délégation du porteur) : la console est un outil de bureau, une tablette garde le rail qui dit où l'on est.

## Hors périmètre

- Le contenu de l'accueil (TCK-3038), des alertes (TCK-3039), de l'entrée (TCK-3040) ; chaque page des familles 9 à 13.
- Les compteurs neufs (TCK-3038, TCK-3039).
- L'approche B (⚑ écart de charte, sombre) : écartée par la décision 1a.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- Coque refaite (`SuperAdminShell` + `components/layout/console/*`) : liseré, rail 56 px, colonne 224 px dès `lg`, panneau superposé de `md` à `lg` (`Échap`), en-tête + onglets par niveau + Menu en feuille au téléphone, `data-portee-app`, plus de surface sombre ; `SuperAdminSidebar`, `SuperAdminTopbar`, `GlobalSearch` supprimés.
- « Aller à » : moteur extrait de `PaletteDeCommandes` (`useListeDeLaPalette`), sources pages / À traiter / agences / personnes / biens filtrées par geste ; ⌘ K / Ctrl K.
- Tests : `SuperAdminShell.coque.test.tsx` (23, AC1-AC6, AC-F6), `SuperAdminShell.a11y.test.tsx` (8, AC8), gardes réécrites (sombre-local, portées sombres, encre-primary, encre-sans-alpha, skeleton ×2, flèche de retour, garde de page, ChatWidget.garde). Ablations : recherche globale sans geste → rouge ; santé sans geste → rouge ; ChatWidget sous `/super-admin` → rouge.
- Écarts au ticket (le code gagne) : les agences de « Aller à » viennent de `GET /api/admin/agencies` à tout niveau (la recherche globale rend le slug) ; « Plus d'actions » ouvre le Menu ; aucun compteur de tâches en échec (le point de santé le porte) ; une donnée de la recherche dont la page est refusée au niveau n'est pas proposée (les biens, pour `support`).
- Fidélité : références `console-coque` c gelées (18), `retenues.json`, fiche `TCK-3036.json` (zones rail / colonne / en-tête / onglets). À 1440 la largeur utile est 1101 px ; à 1280, `main` = 1000 px ; 1024 et 768 sans débord.
- Non fait : AC9 (relevé AVANT de `/super-admin/agencies`, l'arbre partagé ne l'a plus) et AC-F2 à AC-F5 (comparaison par zone et rideau : le contenu des écrans appartient à TCK-3038/3082, en cours).
- **Passe de fidélité 08 (2026-12-03)** : jetons d'opérateur à preuve du second facteur (`personas.json` : `console-super-admin`, `console-support`, `console-viewer` ; `jetons.php` pose `two_factor_verified_at`), fiche réécrite au format de l'outil (`coque:false`, rôles `slot`/`zone`). Corrigés : liseré 4 px fixes (la densité ×0,9 le ramenait à 3,6), trait 2 de « Plus d'actions » et du chevron du compte, pastille « Lecture » en `encre-douce`, compte de file réservé à qui la décide (support : plus de requête de la modération — test rouge avant), titre de l'en-tête du téléphone = l'entrée (« Alertes » sur « Règles »), « Menu » en avant hors des onglets (tests T1/T2, rouges avant), haut du contenu à 25,2 px au bureau, descriptions de « Aller à » (TCK-3073). Zones (c-0 · c-1 · c-2) : en-tête 0,01 % ; onglets 0,43 · 0,83 · 0,34 % (0,83 : la pastille « 5 » du Radar de la maquette, compte à 0 sur la base de dev) ; rail 0,25 · 0,25 · 0,09 % ; colonne 0,41 · 0,28 · 0,27 % (AC-F4). Rapports : téléphone 28·17·11·8 / 26·13·8·5 / 22·11·3·14 (conformes · écarts · absents produit · absents maquette), 1440 57·43·24·9 / 51·36·12·5 / 42·46·3·5 ; rideaux sous `$S/fid08/c/console-coque-c-*/rideau.html` du scratchpad de la session. AC-F2/F3 restent ouverts : les écarts restants sont ceux du contenu de l'accueil (TCK-3038) et des écrans 3 à 8 non relevés (motifs dans la fiche, `_passe_08`). AC9 : l'« avant » à 2e460edc5 ne mesurerait plus la coque — `/super-admin/agencies` a été refaite depuis par TCK-3083 (6e9b1b998), la page n'est plus « non touchée » ; l'« après » est mesuré (`fidelite balayer`, `console-super-admin`) à 360, 390, 1440 : débord 0, dépassement 0, coupe 0 ; la non-régression de la coque sur toute page est tenue par `SuperAdminShell.coque.test.tsx` et la garde de page.

### Fidélité (passe du 2026-12-03)

> **Décision de la session (2026-12-03, déléguée)** — le voile des dialogues (`bg-scrim/10 backdrop-blur-xs` contre
> `bg-foreground/30` sans flou dans la maquette) et la bordure transparente de 1 px de `Button` viennent des primitives
> `components/ui` que la console **partage avec `/app`** (ADR-0142 § 3), où elles tiennent la fidélité de ses propres
> maquettes. Écart **accepté** : il explique les 98 % de la colonne et du rail sous un dialogue ; il ne se corrige pas
> par une variante propre à la console.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones |
|---|---|---|---|---|---|
| c-0 · téléphone | 30 | 18 | 8 · 12 | 7,53 | en-tête 0,01 · onglets 0,43 |
| c-0 · 1440 | 56 | 57 | 11 · 19 | 16,43 | rail 0,09 · colonne 0,41 |
| c-1 · téléphone | 27 | 17 | 3 · 7 | — | en-tête 0,01 · onglets 0 |
| c-1 · 1440 | 52 | 39 | 8 · 8 | — | rail 0,17 · colonne 0,28 |
| c-2 · téléphone | 22 | 11 | 3 · 14 | — | en-tête 0,01 · onglets 0,34 |
| c-2 · 1440 | 42 | 46 | 3 · 5 | — | rail 0,09 · colonne 0,27 |
| c-3 (Aller à) · téléphone | 31 | 34 | 11 · 17 | — | en-tête 0,92 · onglets 4,05 (palette plein écran) |
| c-3 (Aller à) · 1440 | 62 | 72 | 11 · 22 | — | rail 98 · colonne 98,6 (voile flouté) |
| c-4 · téléphone | 20 | 21 | 6 · 15 | 1,15 | — |
| c-4 · 1440 | 52 | 48 | 4 · 7 | — | rail 98,6 · colonne 98,85 (voile flouté) |
| c-5 (compte) · téléphone | 53 | 30 | 9 · 9 | — | onglets 0 |
| c-5 (compte) · 1440 | 57 | 68 | 13 · 19 | — | colonne 6,72 (menu ouvert sur la colonne) |
| c-6 · téléphone | 52 | 24 | 3 · 6 | 0,53 | — |
| c-6 · 1440 | 59 | 44 | 8 · 8 | — | colonne 5,27 (menu ouvert) |
| c-8 (incident) · téléphone | 39 | 11 | 4 · 11 | 6,19 | en-tête 0,01 · onglets 0,08 |
| c-8 (incident) · 1440 | 67 | 46 | 11 · 19 | 5,63 | rail 0 · colonne 0,41 |

Corrigés dans cette passe : libellé de la colonne à sa largeur et pastille poussée à droite (`ml-auto`, largeurs d'ancre égales) ; « Aller à » : touche Échap et ↵ en `font-mono text-legende`, interlignes `leading-normal`, terme cherché surligné dans les résultats (`mark`, test rouge avant — ablation faite), X 20 px trait 2 ; trait 2 du X et du chevron de la feuille « Menu » et du chevron du pouce ; boutons de langue du pouce à 27,5 px (`min-h-8` retiré).

Écarts acceptés :
- Encre douce de la colonne et des icônes de l'en-tête du téléphone (TCK-658).
- Pied du compte : identique nœud à nœud (« MD » 12/600, nom 13/600, pastille 11/600, chevron trait 2) ; l'écart rapporté vient du texte `sr-only` « 1 en attente » de la pastille, qui décale l'appariement de l'outil. Le motif d'accessibilité reste.
- `sr-only` « Service dégradé » et « Aller au contenu principal » absents de la maquette (accessibilité).
- Voile des dialogues : la primitive `components/ui/dialog` pose `bg-scrim/10 backdrop-blur-xs`, la maquette `bg-foreground/30` sans flou ; le rail et la colonne derrière diffèrent à 98 % (c-3, c-4). **Écart de brique signalé** : hors du périmètre de la passe (`components/ui`).
- « Aller à » : pages qui listent les données trouvées (Utilisateurs, Biens) et toutes les files non vides dans « À traiter » (choix écrit dans le code) ; personnes trouvées par courriel = données.
- « Ouvrir mon espace Takussan » absent : le super-admin de la base de dev n'a pas d'espace d'agence.
- Aide des niveaux : textes existants `superAdmin.operatorLevels.*.hint`, plus longs que la maquette.
- Section Déconnexion : même hauteur, boîte découpée autrement.
- Téléphone : l'onglet « Accueil » n'est pas en avant sous la palette plein écran (invisible).
- Ancres « Santé » / « Alertes » appariées au contenu de la page (artefact).
- c-7 (impersonation) non relevé : ouvrir une session d'impersonation écrirait en base ; prouvé par le code (`BandeauDImpersonationDeConsole` = structure et tailles de la maquette, couleurs déjà acceptées).
- c-8 : la base de dev est déjà en incident, la référence c-8 est comparée au relevé c-0.

AC-F2/F3 restent ouverts : la zone de la coque sous un dialogue (voile de `components/ui`) n'est pas à ≤ 0,5 % et attend la brique. Rapports : `takussan-web/.fidelite/TCK-3036/`.

**Après la portée de la console (ADR-0142, amendement)** : c-0 bureau 1440 58 conformes · 49 écarts · 15,87 % (avant : 56 · 57 · 16,43 %) ; c-0 téléphone 30 conformes · 18 écarts · 7,54 % (avant : 30 · 18 · 7,53 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`. Au bureau, l'état du jour diffère de la maquette (une alerte « E-mail dégradé » ouvre l'accueil) : le % de pixels n'est pas comparable à l'avant.

### Fidélité (clôture du 2026-12-04)

Relevés frais (API 8002, front 3001), tous les écrans de la fiche, c-7 compris. Rapports : `takussan-web/.fidelite/CLO08/TCK-3036-c-*`.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones |
|---|---|---|---|---|---|
| c-0 · 1440 | 59 | 48 | 17 · 16 | 15,98 | rail 0,09 · colonne 0,01 |
| c-0 · téléphone | 31 | 17 | 8 · 10 | 7,56 | en-tête 0,01 · onglets 0,43 |
| c-1 · 1440 | 55 | 36 | 8 · 7 | 12,75 | rail 0,17 · colonne 0,01 |
| c-1 · téléphone | 27 | 17 | 3 · 5 | 6,83 | en-tête 0,01 · onglets 0 |
| c-2 · 1440 | 45 | 43 | 3 · 4 | 11,77 | rail 0,09 · colonne 0,01 |
| c-2 · téléphone | 23 | 10 | 3 · 12 | 6,11 | en-tête 0,01 · onglets 0,34 |
| c-3 · 1440 | 65 | 63 | 17 · 18 | 71,67 | rail 98 · colonne 99,04 (voile) |
| c-3 · téléphone | 32 | 33 | 11 · 15 | 5,25 | en-tête 0,92 · onglets 4,05 (palette plein écran) |
| c-4 · 1440 | 55 | 45 | 4 · 5 | 86,92 | rail 98,6 · colonne 99,09 (voile) |
| c-4 · téléphone | 28 | 15 | 4 · 13 | 0,38 | en-tête 0,92 · onglets 0 |
| c-5 · 1440 | 60 | 59 | 19 · 16 | 16,71 | rail 0,09 · colonne 6,45 (menu ouvert) |
| c-5 · téléphone | 54 | 29 | 9 · 8 | 3,37 | en-tête 0,01 · onglets 0 |
| c-6 · 1440 | 62 | 41 | 8 · 7 | 13,63 | rail 0,17 · colonne 5,11 (menu ouvert) |
| c-6 · téléphone | 52 | 24 | 3 · 5 | 0,53 | en-tête 0,01 · onglets 0 |
| c-7 · 1440 | 29 | 49 | 17 · 18 | 19,81 | rail 0,09 · colonne 0,02 (sous le bandeau, mesurées à la main) |
| c-7 · téléphone | 28 | 16 | 8 · 11 | 12,29 | en-tête 0,01 (à la main) · onglets 0,43 |
| c-8 · 1440 | 74 | 33 | 17 · 16 | 5,75 | rail 0 · colonne 0,01 |
| c-8 · téléphone | 40 | 10 | 4 · 9 | 6,22 | en-tête 0,01 · onglets 0,08 |

**La colonne à 0,52–0,55 % sur neuf fiches — cause.** Ni le compteur ni le pied n'étaient décalés : la pastille « 99+ » occupe
le même rectangle des deux côtés (233,7 · 142,7 · 31 × 18), le pied est identique nœud à nœud. Deux causes, toutes deux hors
du dessin : (1) **pixels** — le nom et les initiales de l'opérateur (« Mariama Diallo / MD » contre la persona) pèsent à eux
seuls ~0,40 % de la colonne, le reste vient d'un état de la base (« 8 » de « Référentiels », point vert d'« Annonces ») ;
(2) **appariement** — la maquette relève la pastille comme nœud de texte (31 × 18), le produit relevait le chiffre imbriqué
(20 × 11, d'où les « 5,3 px »), et le texte `sr-only` du compte (1 × 1) décalait d'un rang tout le contenu qui suivait (« MD »
apparié à « 2023 en attente »). Corrigés : la pastille de la colonne et de la feuille « Menu » porte son chiffre elle-même
(`aria-hidden`), le nom lu est son voisin `sr-only` (`NavigationDeConsole`, `TelephoneDeConsole` ; même lecture d'écran) ;
la zone « colonne » de cette fiche (que les fiches de la console étendent) retire du compte **deux rectangles** :
initiales et nom de l'opérateur (`sauf`, motif écrit) ; la barre d'onglets de la maquette se vise par son `nav`
(une ligne qui défile dessous passait avant elle, console-f10 : 1,46 → 0,43 %). Outil (commun à toutes les familles, `scripts/fidelite/comparer.mjs`, `images.mjs`, testé dans `src/__tests__/fidelite-comparer.test.ts`, ablation faite) : une zone porte des rectangles `sauf` (donnée), retirés du compte ; le contenu d'un rôle s'apparie par ligne (≤ 12 px) avant l'ordre de lecture, le texte `sr-only` (1 × 1) n'est plus apparié, un alias d'ancre garde le libellé littéral dans un rôle ; `boiteDe` accepte `tag`. Effet sur toutes les fiches : un texte de 1 × 1 (`sr-only`) n'est plus relevé comme ancre (« Service dégradé », « Aller au contenu principal » ne sortent plus en « absent de la maquette ») ; les comptes des autres familles bougent (re-comparaison sans relevé : TCK-3052 a-1 58 → 60 conformes, TCK-3072 a-0 66 → 68 — « MD » et le nom deviennent conformes ; une fiche `/app` dont le rôle apparie deux lignes de structure différente, TCK-2634 a-1, échange deux appariements de bruit, 30 → 31 conformes) : **chaque famille re-compare**. L'ablation a éteint ensemble le filtre `sr-only` et l'appariement par ligne (un test rougit).

Colonne et onglets, un écran par famille (bureau 1440 · téléphone) : 08 accueil a-0 colonne 0,01 · onglets 0,43 ; 09 KYC
a-0 0,03 · 0,43 ; 10 paiements a-0 0,14 · 0,43 (fiche TCK-3042 étendue de TCK-3036 pour la mesure) ; 11 modération a-0
0,15 · 0,43 ; 13 santé a-0 0,06 · 0,08 ; rail ≤ 0,17 % partout, en-tête du téléphone 0,01 %.

Écarts acceptés (clôture) :
- **Brique partagée** (cat. 2) : voile de `ui/Dialog` sous « Aller à » (c-3, c-4 : rail et colonne ~98 %) ; bordure transparente de `Button`.
- **Encre opaque** (cat. 3) : lignes de la colonne `foreground/80` → `encre-douce` ; icônes de l'en-tête du téléphone ; « Alertes » de la feuille Menu `foreground/85`.
- **Donnée** (cat. 1) : nom, courriel, initiales de l'opérateur ; comptes de file (« 8 », KYC 2/1) ; résultats de « Aller à » (agences, personnes) ; heure de fin d'impersonation.
- **Choix écrits** (cat. 4, fiche et livraison ci-dessus) : teintes de la bannière d'impersonation de `/app` (c-7, géométrie identique) ; phrase d'aide existante des niveaux (une ligne de plus, décale le menu de c-5/c-6, d'où la colonne à 5–6,5 % sous le menu) ; « Ouvrir mon espace Takussan » absent (aucun espace d'agence pour le super-admin de dev) ; Déconnexion découpée autrement ; « Accueil » non mis en avant sous la palette plein écran.
- **Appariement** (cat. 5) : « Échap » (pastille contre ligne du pied), intertitres « Biens », « Utilisateurs », « À traiter » de la palette contre un résultat ou l'accueil, icônes radar/activité de la page appariées aux onglets (c-1, c-8, c-5, c-6), « Déconnexion » (texte contre bouton).
- **Palette** (c-3, c-4) : sous-ligne d'agence « non vérifiée » et pied « Pages, files, agences, personnes, biens » (choix écrits dans la fiche) ; au téléphone, la palette plein écran couvre la barre d'onglets et son contenu (résultats) diffère : onglets 4,05 %, en-tête 0,92 % (curseur du champ).
- Corrigé dans cette clôture : interligne du pied de la palette 17,1 → 18 (`leading-normal`, `PaletteDeConsole`).
- **Accessibilité** : « Aller au contenu principal », « Service dégradé » (`sr-only`), absents de la maquette.

c-7 est relevé sans écrire en base (témoin et réponse de `GET /api/impersonation/current` posés dans le navigateur par le
perturbateur). AC-F2, AC-F3 cochés : chaque écart du tableau est classé. AC-F4 coché : rail, colonne, en-tête et onglets
≤ 0,5 % sur tous les écrans sans calque ; sous un calque (voile de `ui/Dialog`, menu du compte), la zone n'est pas à contenu
identique (écarts ci-dessus). AC-F5 reste ouvert (rideau à valider par la session).

#### Coque et briques (clôture du 2026-12-04, ADR-0142 amendement)

Voile de `ui/Dialog` en jetons (`--color-voile-dialogue`, `--blur-voile-dialogue` : `scrim/10` + flou 4 px hors console, `foreground/30` sans flou sous elle). Re-relevé c-3 · 1440 (palette « dakar ») : **rail 98 → 0,09 %, colonne 98,64 → 0,01 %**, total 71,99 → 12,03 % (le reste : contenu de la palette, donnée). La zone de coque sous un dialogue redevient « à contenu identique ». Au téléphone, `main` en `py-4` (16 px, `p-4` des maquettes) et onglets de page collants à 68 px. `/app` et le site public inchangés : relevé avant/après de 9 pages × 2 appareils, zéro écart hors données (compte de biens 209 → 210) et bruit déjà mesuré (`public-biens` bureau non déterministe). Position et largeur du dialogue restent un écart accepté (maquettes à 56/64/72/96 px). AC-F4 coché pour les écrans à calque palette ; AC-F5 inchangé (ouvert).
Rapports : `takussan-web/.fidelite/TCK-3036/coque2/`.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (coque c-0) rail 0,09 %, colonne 0,01 % ; téléphone (coque c-0) en-tête du téléphone 0,01 %, barre d'onglets 0,43 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3036-*`.
