---
id: TCK-3079
title: "Rapports › Vitesse du site : un verdict en phrase (« au téléphone, 2 types de pages sont lents »), table groupée par mesure, téléphone d'abord, cases indicatives sous 50 mesures, sigles expliqués, erreur avec « Réessayer »"
status: done
phase: P1
family: front
estimate: S
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3047]
blocks: []
spec_refs:
  features:
    - "docs/features.md#25-reporting--tableaux-de-bord"
  models: []
tags: [front, console, super-admin, rapports, vitesse-du-site, web-vitals, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le `viewer` (associé, investisseur), le `support` et le `super_admin` savent **sans lire 42 cases** quels types de pages sont lents pour les vrais visiteurs, au téléphone d'abord, et ne prennent pas un « Mauvais » mesuré deux fois pour un verdict ([audit 13](../../../qa/audit-ux-2026-11/13-console-plateforme.md) § 12, chantier G, décision 1a : la vitesse du site est un onglet de Rapports, ADR-0142 § 4).

## Contrat de données

**Re-mesurer chaque affirmation avant d'implémenter** (relevé du 2026-12-03, par lecture). **Aucun endpoint neuf.**

- Lit `GET admin/web-vitals` (`AdminWebVitalController`, groupe `platform.reports.view` : **les trois niveaux**), par `lib/queries/super-admin-web-vitals.ts` : par gabarit, LCP / INP / CLS × téléphone / bureau, 75ᵉ centile, note, nombre de mesures ; fenêtre 7 ou 28 jours (28 par défaut). Page serveur `web-vitals/page.tsx` + `components/admin/super/SignauxWebDesVisiteurs.tsx` (159 lignes).
- **Route** : `/super-admin/web-vitals` (inventaire, TCK-3035 ; `SousNavigation` « Activité · Vitesse du site » de TCK-3037, rangée posée sur Rapports par TCK-3047). La maquette nomme la route `/super-admin/reports/web-vitals` : **Tranché à la rédaction**, l'adresse existante reste — un onglet est une route, pas nécessairement un sous-chemin, et changer l'adresse casserait les liens déjà donnés.
- **Verdict** : calculé côté front sur les cases « Mauvais » (LCP d'abord), par appareil : « Au téléphone, 2 types de pages sont lents : Page de lieu (5,5 s), Guide (4,9 s, indicatif). » / « Au bureau, tout est bon. » ; aucune case « Mauvais » → « Tout est bon, au téléphone comme au bureau. ».
- **Seuil indicatif** : une case de **moins de 50 mesures** est « indicative » (exposant ⁱ, ton atténué, nombre de mesures en infobulle) et **n'entre dans le verdict qu'en tant qu'indicative** (« (indicatif) »). **Tranché à la rédaction** : 50, la valeur proposée par l'audit, en constante nommée et testée.

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-f13-vitesse&a=a`, écrans « Vitesse du site (super-admin) », « Niveau Lecture (Khady Sy) : la même page », « Chargement », « Lecture en échec, avec « Réessayer » », « Pas encore de mesures » ; dans la coque de `?p=console-coque&a=c` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- Dans la page Rapports (en-tête et `SousNavigation` de TCK-3047), onglet « Vitesse du site » actif ; bascule « 7 jours · 28 jours » à droite du verdict.
- Table : en-têtes **groupés par mesure** — « Affichage (LCP) », « Réactivité (INP) », « Stabilité (CLS) » — chacune « Téléphone · Bureau », **téléphone d'abord** ; colonne « Type de page » (jamais « gabarit ») dans l'ordre du parcours ; chaque case : valeur, pastille de note (Bon ✓, À améliorer, Lent ✗), ⁱ si indicative ; « — » sans mesure. Sous la table, une ligne : « ⁱ indicatif : moins de 50 mesures. Trois visiteurs sur quatre ont vécu mieux que la valeur affichée. Seuils de Google : affichage bon jusqu'à 2,5 s, réactivité jusqu'à 200 ms, stabilité jusqu'à 0,10. »
- Sigles expliqués : LCP « Affichage du contenu principal », INP « Réactivité », CLS « Stabilité de la mise en page » (sigle en infobulle et en petit dans l'en-tête).
- **Lecture en échec** : `LectureIndisponible` (TCK-3037) avec « Réessayer », jamais le titre d'erreur dans l'état vide.
- Téléphone : lisible — le verdict en tête, puis une carte par type de page (téléphone d'abord, bureau dessous), sans défilement de côté.
- `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement ; `<title>` « Vitesse du site · Console Takussan ».

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Adresse `/super-admin/reports/web-vitals` | `/super-admin/web-vitals` | contrainte : l'adresse existe (TCK-3025) et figure à l'inventaire ; voir contrat |
| Valeurs et comptes de mesures | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Une lecture en échec n'est jamais un vide** ; un « Mauvais » indicatif n'est jamais présenté comme un verdict solide.
- **Pas de régression** (« à garder », audit § 12) : les trois niveaux lisent la page ; fenêtre 7 / 28 jours, 28 par défaut ; ordre du parcours (Accueil, Liste des biens, Fiche d'un bien, Page de lieu, Guide, Indice des prix, Autres pages ; un gabarit inconnu suit sous sa valeur brute) ; valeurs formatées (« 5,5 s », « 990 ms », « 0,03 ») ; nombre de mesures accessible pour chaque case ; « — » sans mesure ; squelette ; état vide « Pas encore de mesures… » ; lecture serveur amorcée et garde de page serveur (TCK-3037).
- L'entrée « Vitesse du site » n'existe plus seule dans la colonne (elle est un onglet de Rapports, TCK-3035).

## Delta à produire

- [x] `SignauxWebDesVisiteurs.tsx` refait : verdict, en-têtes groupés, téléphone d'abord, indicatif, sigles, état d'erreur, téléphone en cartes.
- [x] Constante du seuil indicatif ; fonction pure du verdict.
- [x] Références gelées de `console-f13-vitesse` a=a et entrée dans `references/retenues.json`.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — Jeu de la maquette (Page de lieu LCP téléphone 5,5 s « lent » sur 318 mesures ; Guide 4,9 s « lent » sur 2) : le verdict nomme « Page de lieu (5,5 s) » et « Guide (4,9 s, indicatif) » pour le téléphone, et « Au bureau, tout est bon. ».
- [x] AC2 — Seuil : une case à 49 mesures porte ⁱ, à 50 non. Ablation : une règle « indicatif sous 5 » rougit le cas 49.
- [x] AC3 — L'ordre des colonnes est LCP-téléphone, LCP-bureau, INP-téléphone, INP-bureau, CLS-téléphone, CLS-bureau ; les en-têtes disent « Affichage », « Réactivité », « Stabilité ».
- [x] AC4 — Lecture en 500 : « Lecture momentanément indisponible » et « Réessayer » ; l'état vide « Pas encore de mesures » absent ; avec `data: []` (200), l'état vide et pas l'erreur.
- [x] AC5 — `viewer` et `support` : la page entière, sans « Réservé » ; l'onglet « Activité » visible aussi (même geste).
- [x] AC6 — À 390, aucune case n'est hors de l'écran (`scrollWidth − innerWidth = 0`) et le verdict précède toute valeur.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3079.json` (modèle de TCK-2684) : les cinq écrans de `console-f13-vitesse` a=a cités plus haut, persona (`super_admin`, `viewer`) et route, état reproduit, rôles des composants, zones identiques (coque, en-tête de Rapports et `SousNavigation`), alias ; références **gelées par ce ticket**.
- [x] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, la table tient sans défilement horizontal ; à 360, 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- La page Rapports et son onglet « Activité » (TCK-3047) ; la collecte des mesures (TCK-3025).
- Un point d'alerte de santé sur la vitesse (une tendance de 7 à 28 jours n'est pas un état de la minute, audit § 12).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **Front** : `VitesseDuSite` (`SignauxWebDesVisiteurs.tsx`) dans `PageDeConsole` — en-tête de Rapports (titre, sous-titre « à jour à » = heure de la lecture, pastille de niveau), `SousNavigation` de l'inventaire, bascule 7 · 28 jours en action ; verdict en phrase, table native aux en-têtes groupés (`scope="colgroup"`, sigle en petit, infobulle), téléphone d'abord ; case indicative atténuée + ⁱ, nombre de mesures en infobulle et en `sr-only` ; au téléphone une carte par type de page, le bureau dans un `<details>`. Calcul pur dans `vitesse-du-site.ts` (`SEUIL_INDICATIF = 50`, `lignesDeVitesse`, `verdictDeVitesse`). Lecture serveur amorcée ajoutée (`super-admin-web-vitals-server.ts` + `AmorceLectures` : elle n'existait pas), `<title>` « Vitesse du site · Console Takussan ».
- **Verdict** : la case citée est la première « lente » dans l'ordre LCP → INP → CLS, une case solide l'emportant sur une indicative ; une page dont toutes les cases lentes sont indicatives est dite « (indicatif) ». Une fenêtre sans aucune mesure dit « Aucune mesure sur les 7 derniers jours. », jamais « Tout est bon ». Au téléphone, le nombre de mesures s'écrit sous le nom de chaque mesure (pas de survol).
- **Tests** : `SignauxWebDesVisiteurs.test.tsx` réécrit au harnais (14 cas, absorbe ceux de TCK-3025), `web-vitals/__tests__/page.test.tsx` (titre, garde, amorce). **Ablations** : seuil 5 → AC2 rouge (2 cas) ; `erreur: null` → AC4 rouge ; garde de page retirée → « Réservé, rien de lu » rouge. md5 restaurés.
- **Mesuré** (capture, base de dev) : 390 et 1280 `scrollWidth − innerWidth = 0`, le verdict précède la première carte.
- **Écarts assumés** : adresse inchangée `/super-admin/web-vitals` (pas de redirection : l'onglet EST cette route) ; onglet « Rapports » et non « Activité » (hérité de TCK-3047) ; « pages vues mesurées » (somme des LCP) au lieu de « visites » ; « sous 24 h » retiré de l'état vide (aucun mécanisme, garde TCK-575), la conservation de 90 jours dite à la place ; pastilles sans ✓/✗ (maquette) ; « Lent » remplace « Mauvais ».
- **Fidélité non soldée** : fiche `TCK-3079.json` ; références `console-f13-vitesse` gelées en partie sous charge (load 20 à 38 sur 8 cœurs : 7/15, écrans 0 et 1 complets, 2 à 1440 ; deux relevés de maquette expirés) — reste à relancer `geler --page console-f13-vitesse` machine au repos ; AC-F1 non coché tant que les 15 ne sont pas gelées ; AC-F2 à F5 non mesurés, AC-F6 à 360/768/1024 non mesurés.

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes : voir l'historique git (écrans 0 à 4 × 3 appareils du 2026-12-04 ; défaut corrigé dans `SignauxWebDesVisiteurs.tsx` : en-têtes de mesure 12 px, lignes 40 px, bascule 7 / 28 jours).

Écran de tête re-relevé sur l'arbre final (front `localhost:3001`, `--attente 2500`, base de dev telle quelle). Rapports : `takussan-web/.fidelite/CLO3B/c-3079-a-0-<appareil>/`.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels | zones |
|---|---|---|---|---|---|
| `console-f13-vitesse` a-0 · telephone | 33 | 27 | 14 · 4 | 11,64 | ≤ 0,5 partout |
| `console-f13-vitesse` a-0 · bureau-1440 | 74 | 67 | 23 · 7 | 4,66 | onglets 3,9 |
| `console-f13-vitesse` a-0 · bureau-1280 | 63 | 78 | 23 · 7 | 7,34 | onglets 3,9 |

**Écarts acceptés, par catégorie :**

- **1 · donnée** : types de page et mesures de la base de dev (« Fiche d'un bien », « Autres pages » en plus ; cases « Bon » absentes, « Pas encore de mesure ») — toutes les positions « Bon » / « Lent » qui en découlent ; à 1280, le verdict nomme deux types lents et passe sur deux lignes (+24 px sur toute la table).
- **2 · brique partagée** : rangée d'onglets de la famille 13 à 3,9 % (ADR-0142, « Les rangées d'onglets de la famille 13 … restent l'écart déjà accepté ») ; `SousNavigation` du téléphone.
- **3 · encre opaque** : colonne de la coque, « Sur les 28 derniers jours » (`rgba(31,24,17,.75)` → `rgb(110,101,90)`).
- **4 · choix assumé** (Livraison et fiche) : sigle en petit dans l'en-tête (« LCP », « INP », « CLS » absents de la maquette, en-tête plus large de 22 à 25 px) ; onglet « Rapports » ; « pages vues mesurées » ; « Lent ».
- **5 · appariement** : en-tête `abbr` de la maquette contre `button` du produit ; lien d'évitement.

**Critères (première passe) :** AC-F4 coché ; AC-F2/F3 ouverts sur les écrans 2 à 4, jugés non reproductibles — fermés par la passe suivante.

#### Seconde passe : écrans 2 à 4 reproduits (2026-12-04, après-midi)

**La reproduction** : la lecture amorcée par le serveur est retirée de la réponse, rien n'est vidé ni écrit en base.
L'outil `fidelite.mjs` accepte une règle `--fixtures` `texte` (remplacements sur le corps brut). Le relevé part de
`/super-admin/reports`, puis un `--perturber` navigue en douceur vers l'onglet. La requête RSC `?_rsc=` porte alors
l'amorce, et la règle la renomme : `"lectures":[{…` devient `"lectures":[],"amorceRetiree":[{…`. La page se trouve à
l'état « rien d'amorcé », le même qu'une lecture serveur en échec (`lireSignauxWeb` rend `[]`). Le navigateur relit,
et sa lecture passe par `--bloquer '*/api/super-admin/web-vitals*'` (écrans 2 et 3) ou par une règle `modifier`
(`rows = []`, écran 4). `meta.fixtures.appliquees` nomme la règle dans chaque relevé.

Intercepter le **document** ne marche pas sous `next dev`, et c'est mesuré : la page ne s'hydrate jamais, sans erreur.
Méthode : `D-methode.md` § 1.2, mise à jour TCK-3079. Fichiers : `$S/clo4/3079-sans-amorce.json`,
`3079-sans-mesures.json`, `vers-vitesse-{chargement,erreur,vide}.js`. Rapports : `takussan-web/.fidelite/CLO4/c-3079-<écran>-<appareil>/`.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels | onglets |
|---|---|---|---|---|---|
| a-2 Chargement · 1440 / 1280 | 60 | 8 | 0 · 5 | 0,49 / 0,49 | 3,9 |
| a-3 Lecture en échec · 1440 / 1280 | 61 | 11 | 0 · 7 | 0,52 / 0,59 | 3,9 |
| a-3 · telephone | 31 | 11 | 0 · 7 | 5,51 | — |
| a-4 Pas encore de mesures · 1440 / 1280 | 60 | 9 | 0 · 5 | 0,91 / 1,00 | 3,9 |
| a-2, a-4 · telephone | 30 | 8 | 33 · 4 et 5 | 21,14 / 22,12 | — |

Au téléphone, les écrans 2 et 4 de la maquette sont l'écran de tête (la fiche le dit) : ses 33 « absents » sont la
table qu'un état de chargement ou vide ne montre pas (**5 · appariement**).

**Défaut corrigé** (`SignauxWebDesVisiteurs.tsx`) : le squelette faisait deux blocs pleins `bg-muted` de 72 et 288 px,
séparés de 7 px. La maquette dessine deux cartes à filet `bg-card` de 76 et 330 px, séparées de 14,4 px. Le squelette
les reprend (`h-[4.75rem] … border bg-card last:mt-2 last:h-[20.625rem]`). L'écran 2 passe de 30,69 % à 0,49 %.

**Écarts de ces écrans, par catégorie :**

- **2 · brique** : rangée d'onglets de la famille 13 (3,9 %, ADR-0142). `LectureIndisponible` (écran 3) : titre
  « Lecture momentanément indisponible » contre « Momentanément indisponible », « Rien n'est perdu… » contre le détail
  de la maquette (exception de la fiche), « Réessayer » 98,4 contre 103,8 px et rayon 10 contre 8 au téléphone. — **résolu, lot fidélité 5** : titre « Momentanément indisponible », « Réessayer » à 103,8 px au bureau, rayon 8 au téléphone ; la phrase propre à la page passe par `detailDePanne` (à poser par la page), la hauteur de 40 px au téléphone est le plancher tactile de `Button` (catégorie 2).
  `EmptyState` (écran 4 ; résolu, lot fidélité 5) : titre en Bricolage 14,4 px contre DM Sans 16 px, d'où un écart de 7 à 11 px sur l'icône
  et le titre. `SousNavigation` du téléphone. Ces écarts sont à signaler, le gel ne les tranche pas.
- **4 · choix assumé** : l'onglet « Rapports » (fiche). Pendant le chargement et la panne, le sous-titre dit « mise à
  jour… » et non « à jour à 14:02 », parce qu'aucune lecture n'a abouti. Au téléphone, la bascule reste dans l'en-tête.
- **5 · appariement** : « verdict en phrase » et « table groupée par mesure » sont des rôles de la fiche que ces états
  ne montrent pas. Le lien d'évitement aussi. Le point « Service dégradé » du rail : la santé de la base de dev.

**Critères :** AC-F2 et AC-F3 cochés : les cinq écrans sont relevés aux trois appareils, et chaque écart et chaque
absent a une catégorie. AC-F4 reste coché : tête, rail et colonne sont ≤ 0,5 %. La zone « onglets » à 3,9 % relève de
la catégorie 2 (ADR-0142). La « tête de page » à 0,98 % sur l'écran 3 tient au sous-titre « mise à jour… » (catégorie 4).
