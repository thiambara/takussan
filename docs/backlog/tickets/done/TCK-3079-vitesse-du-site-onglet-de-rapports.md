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
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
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

### Fidélité (passe du 2026-12-03)

Relevé `releve` + `compare` sur `console-f13-…` a=a, persona du ticket, `FIDELITE_BASE_MAQUETTES=http://localhost:3001` ; rapports dans `takussan-web/.fidelite/TCK-3079/` (`cote-a-cote.png`, `rapport.json` par écran × appareil).

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels |
|---|---|---|---|---|---|
| a-0 Vitesse du site (super-admin) | telephone | 33 | 25 | 16 + 11 | 21.59 % |
| a-0 Vitesse du site (super-admin) | bureau-1440 | 58 | 83 | 23 + 26 | 6.43 % |
| a-0 Vitesse du site (super-admin) | bureau-1280 | 58 | 83 | 23 + 26 | 7.8 % |
| a-1 Niveau Lecture (Khady Sy) : la même page | telephone | 25 | 24 | 17 + 13 | 23.75 % |
| a-1 Niveau Lecture (Khady Sy) : la même page | bureau-1440 | 45 | 86 | 23 + 26 | 6.41 % |
| a-1 Niveau Lecture (Khady Sy) : la même page | bureau-1280 | 44 | 87 | 23 + 26 | 7.8 % |
| a-2 Chargement | telephone | — | — | — | non relevé : chargement non tenu : la lecture est amorcée côté serveur, le relevé montre la page chargée (vérifié : 307 nœuds, mêmes que a-0) |
| a-2 Chargement | bureau-1440 | — | — | — | non relevé : chargement non tenu : la lecture est amorcée côté serveur, le relevé montre la page chargée (vérifié : 307 nœuds, mêmes que a-0) |
| a-2 Chargement | bureau-1280 | — | — | — | non relevé : chargement non tenu : la lecture est amorcée côté serveur, le relevé montre la page chargée (vérifié : 307 nœuds, mêmes que a-0) |
| a-3 Lecture en échec, avec « Réessayer » | telephone | — | — | — | non relevé : échec non reproduit : la lecture est amorcée côté serveur, `--bloquer` ne la coupe pas (relevé identique à a-0) |
| a-3 Lecture en échec, avec « Réessayer » | bureau-1440 | — | — | — | non relevé : échec non reproduit : la lecture est amorcée côté serveur, `--bloquer` ne la coupe pas (relevé identique à a-0) |
| a-3 Lecture en échec, avec « Réessayer » | bureau-1280 | — | — | — | non relevé : échec non reproduit : la lecture est amorcée côté serveur, `--bloquer` ne la coupe pas (relevé identique à a-0) |
| a-4 Pas encore de mesures | telephone | — | — | — | non relevé : pas de mesures : la base de dev en porte, les retirer est interdit |
| a-4 Pas encore de mesures | bureau-1440 | — | — | — | non relevé : pas de mesures : la base de dev en porte, les retirer est interdit |
| a-4 Pas encore de mesures | bureau-1280 | — | — | — | non relevé : pas de mesures : la base de dev en porte, les retirer est interdit |

**Corrigé dans cette passe :**

- Verdict en `text-action leading-normal` (au lieu de `text-base leading-snug`), ligne de période en `text-ui` (`SignauxWebDesVisiteurs.tsx`).
- Huit références `console-f13-vitesse` manquantes gelées sous le verrou (a-2 téléphone et 1280, a-3 et a-4 sur les trois appareils) : 15/15. `gel.json` et `JOURNAL.md` sont à jour.

**Écarts acceptés :**

- Le rôle « explication sous la table » est retiré de la fiche : il visait la mauvaise boîte.
- Le texte sr-only « Pas encore de mesure » apparaît comme absent de la maquette.
- La zone d'onglets est à 3,5 % : écart de `SousNavigation` (la brique).
- Voile des dialogues et des feuilles (≈ 80 % de pixels sur les écrans à dialogue, rail et colonne ≈ 98 %) et bordure transparente de `Button` : primitives partagées avec `/app`, écart accepté ([ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) § 3).
- Écart de brique (passe des briques à part, non corrigé ici) : `Button` sm (28,8 px au lieu de 32, rayon 9 au lieu de 7,2), `Select`, `DataTable` (en-têtes graisse 700, 28,8 px, non capitales 11 px ; lignes 36 au lieu de 40), `StatusBadge` et pastilles (10,8 px), `PuceDeFiltre` (28,8 au lieu de 30) à la densité ×0,9 ; trait des icônes (1,5 au lieu de 2) ; `PageDeConsole` (`space-y-6`, fil d'Ariane, H1 du téléphone).
- Écart de coque : zone « colonne » à 0,52–0,55 % (> 0,5 %) — ordre avatar/nom au pied, icône du rail `settings` au lieu de `sliders-horizontal`, boîte active ; `SousNavigation` au téléphone (14 px au lieu de 15, 44 px au lieu de 48). D'où AC-F4 non coché.
- Encre translucide : aucune corrigée ici (TCK-658, accepté d'avance).
- Données : la base de dev n'est pas le jeu de la maquette (noms, comptes, dates) — les écarts de texte qui en viennent sont des absents « des deux côtés », pas des défauts.

**Critères :** AC-F1 est coché : la fiche existe et les références sont complètes. AC-F5 est coché : c'est le tableau. AC-F6 est coché : `balayer` 360/768/1024/1280 : débord 0, dépassement 0, aucune coupe ; à 1280, la table tient sans défilement. AC-F2 et AC-F3 restent ouverts, à cause des écarts de brique et des écrans 2, 3 et 4 non reproduits. AC-F4 reste ouvert : onglets 3,5 %.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 66 conformes · 75 écarts · 5,33 % (avant : 58 · 83 · 6,43 %) ; a-0 téléphone 33 conformes · 26 écarts · 18,25 % (avant : 33 · 25 · 21,59 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevés du 2026-12-04, tous postérieurs au dernier changement de code de la page (un rapport plus ancien est refusé par le script de tableau), front `localhost:3001`, API `127.0.0.1:8002`. Les états que la base de dev ne montre pas sont obtenus par `--fixtures` (réponse de l'API réécrite dans le navigateur, rien en base, `meta.fixtures.appliquees` vérifié non vide sur chaque relevé) ou, pour les tâches en échec, par trois lignes `failed_jobs` AJOUTÉES sous le verrou `semis` puis retirées (« posés : 3 », « retirés : 3 »). Zones : « ≤ 0,5 partout » quand aucune zone ne dépasse 0,5 %.

**Écrans 2, 3 et 4 non reproduits** (chargement, lecture en échec, pas encore de mesures) : la page lit les mesures côté serveur (`lireSignauxWeb`, `super-admin-web-vitals-server`) — `--sans-attente-donnees`, `--bloquer` et `--fixtures` ne voient que le navigateur (limite écrite dans `D-methode.md`), et vider la table serait une suppression. Leurs lignes relèvent la page lue, comparée à la référence de l'état.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones |
|---|---|---|---|---|---|
| `console-f13-vitesse` a-0 · telephone | 33 | 26 | 15 · 4 | 15,75 | ≤ 0,5 partout |
| `console-f13-vitesse` a-0 · bureau-1440 | 74 | 67 | 23 · 7 | 4,65 | onglets (SousNavigation, TCK-3037) 3,52 |
| `console-f13-vitesse` a-0 · bureau-1280 | 63 | 78 | 23 · 7 | 7,29 | onglets (SousNavigation, TCK-3037) 3,52 |
| `console-f13-vitesse` a-1 · telephone | 25 | 26 | 15 · 5 | 19,54 | ≤ 0,5 partout |
| `console-f13-vitesse` a-1 · bureau-1440 | 60 | 71 | 23 · 7 | 4,64 | tête de page (titre et sous-titre) 1,41 ; onglets (SousNavigation, TCK-3037) 3,52 |
| `console-f13-vitesse` a-1 · bureau-1280 | 49 | 82 | 23 · 7 | 7,28 | tête de page (titre et sous-titre) 1,41 ; onglets (SousNavigation, TCK-3037) 3,52 |
| `console-f13-vitesse` a-2 · telephone | 33 | 26 | 15 · 4 | 15,75 | état non reproduit (voir plus haut) |
| `console-f13-vitesse` a-2 · bureau-1440 | 60 | 7 | 1 · 76 | 9,92 | état non reproduit (voir plus haut) |
| `console-f13-vitesse` a-2 · bureau-1280 | 60 | 7 | 1 · 76 | 10,68 | état non reproduit (voir plus haut) |
| `console-f13-vitesse` a-3 · telephone | 30 | 7 | 5 · 23 | 7,78 | état non reproduit (voir plus haut) |
| `console-f13-vitesse` a-3 · bureau-1440 | 60 | 7 | 5 · 76 | 14,88 | état non reproduit (voir plus haut) |
| `console-f13-vitesse` a-3 · bureau-1280 | 60 | 7 | 5 · 76 | 13,56 | état non reproduit (voir plus haut) |
| `console-f13-vitesse` a-4 · telephone | 33 | 26 | 15 · 4 | 15,75 | état non reproduit (voir plus haut) |
| `console-f13-vitesse` a-4 · bureau-1440 | 60 | 7 | 2 · 76 | 10,22 | état non reproduit (voir plus haut) |
| `console-f13-vitesse` a-4 · bureau-1280 | 60 | 7 | 2 · 76 | 12,11 | état non reproduit (voir plus haut) |

Rapports : `takussan-web/.fidelite/TCK-3079/a-<écran>-<appareil>/`.

**Écarts acceptés, par catégorie :**

- **1 · donnée** : types de page de dev (« Autres pages », « Fiche d'un bien » en plus) et cases sans mesure (« Bon » absent, « Pas encore de mesure »).
- **2 · brique partagée** (signalée, non corrigée ici) : trait des icônes lucide 1,5/1,75 contre 2 (portée `/app` de `globals.css`) ; `SousNavigation` (onglets du téléphone 14/44 contre 15/48) ; zone « onglets » 3,5 % au bureau sur tous les écrans.
- **4 · choix assumé** (Livraison) : onglet « Rapports » ; « pages vues mesurées » ; pastilles sans ✓/✗ ; « Lent » au lieu de « Mauvais ».

**Défauts corrigés :** `SignauxWebDesVisiteurs.tsx` : en-têtes de mesure 10,8 → 12 px, lignes 36 → 40 px, bascule 7 / 28 jours 32 px en 13 px.

**Reste :**

- Écrans 2 à 4 non reproduits (ci-dessus).
- Écran 1 (niveau Lecture) : zone « tête de page » 1,41 %.

Les catégories ci-dessus nomment les écarts relevés, pas leur totalité : les rapports portent 719 lignes d'écart de page (positions comprises), d'où AC-F2 ouvert.

**Critères (clôture) :** AC-F2 ouvert ; AC-F3 ouvert ; AC-F4 ouvert. AC-F5 : ce tableau. `balayer` 360/768/1024/1280 du 2026-12-04 sur les pages touchées : débord 0, dépassement 0, aucune coupe.

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-0 · bureau-1440 : 67 → 67 écarts, 4,65 → 4,65 % ; a-0 · telephone : 26 → 27 écarts, 15,75 → 11,64 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Famille 13 : la rangée d'onglets du téléphone suit la forme majoritaire (écart accepté, cf. TCK-3076) ; pixels 15,75 → 11,64 %. Zone « onglets » du bureau à 3,52 % (contenu de la vitesse du site, inchangé). Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre final — bureau 1440 (f13-vitesse a-0) rail 0,0 %, colonne 0,01 %, tête de page (titre et sous-titre) 0,34 %, onglets (SousNavigation, TCK-3037) 3,9 % ; téléphone (f13-vitesse a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,1 %. Zone « onglets » au bureau à 3,9 % : rangée de la famille 13, écart accepté par l'ADR-0142. Elle était à 3,52 % ; le reste de la hausse vient du trait de l'onglet courant, désormais visible au bureau. Rapports : `takussan-web/.fidelite/COQUE3/t/fin-TCK-3079-*`.
