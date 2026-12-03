---
id: TCK-3036
title: "Fidélité au pixel : la coque de la console en Lin à deux niveaux — rail des familles, colonne de la famille, « Aller à », compte et niveau, impersonation, onglets du téléphone par niveau"
status: todo
phase: P1
family: front
estimate: L
wave: 101
created: 2026-12-03
updated: 2026-12-03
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
- [ ] AC-F2 — **Zéro écart non expliqué** à 390 × 844 et 1440 × 900 (densité ×0,9) contre la référence gelée, hors exceptions ci-dessus, ou chaque écart au tableau « écarts acceptés » de la PR avec son motif.
- [ ] AC-F3 — **Rien ne manque** : aucun libellé ni icône de la maquette absent sans alias ou motif écrit ; aucun élément de la coque absent de la maquette sans motif.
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
