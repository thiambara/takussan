---
id: TCK-3032
title: "Pages de l'indice et de sa méthode, et bloc de l'indice sur les pages de lieu"
status: done
phase: P1
family: front
estimate: M
wave: 100
created: 2026-11-28
updated: 2026-12-01
depends_on: [TCK-3027, TCK-3028, TCK-3031]
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
tags: [seo, front, indice, decision-2026-11-28]
---
## Objectif utilisateur

Que le visiteur lise en un coup d'œil le loyer médian d'un quartier, comprenne d'où vient le chiffre, et puisse le
reprendre en citant Takussan ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 3).

## Contrat de données

Endpoints de TCK-3031 (`/api/public/market-index`, `…/history`, `….csv`).

## Direction UX / Artistique

**Maquette retenue par le porteur le 2026-11-29** (Q16), qui fait foi : **indice A, « Le tableau »** (`indice.tsx`,
`IndiceA`, `indice/a`) — le tableau quartier × type, médiane en grand, Q1–Q3 et échantillon dessous, une carte par
quartier au téléphone — **avec le bloc « Citer ce chiffre » de D** (`IndiceD`) : la phrase de citation complète
(« Indice Takussan, <période> : loyer mensuel médian demandé pour <type> à <quartier> (<ville>), <montant>, sur <n>
annonces. Licence CC BY 4.0. ») et un bouton « Copier la citation ». États : publié, et au lancement « rien de
publiable ». **Méthode** : la proposition unique (`Methode`, `methode/a`) — sept points numérotés, un exemple de ligne
du CSV, les versions de la méthode.

Les maquettes sont **locales, hors git** (`.git/info/exclude`) : sur le poste du porteur, `takussan-web/src/app/[locale]/(public)/playground/maquettes-seo/`, servies sous
`/fr/playground/maquettes-seo/<page>/<approche>?vue=double` (téléphone 390 et bureau côte à côte). Elles sont la
référence de fidélité, relevée à 360 et 1280 ; leur code n'est **jamais copié tel quel** (textes en dur, données
fictives) : le gabarit passe par next-intl, les primitives du design system et les données réelles.

Intention : un tableau lisible par quartier et par type, la médiane en
grand, la fourchette Q1–Q3 discrète, la taille d'échantillon et la date toujours visibles, la mention « prix demandés »
et la licence en pied, un lien « Télécharger les données (CSV) » ; la page de méthode est un texte court et précis.
Graphiques : suivre la compétence `dataviz` du compte.

## Contraintes strictes (métier)

- Routes `/{langue}/price-index` et `/{langue}/price-index/method` (segments en anglais) ; `hreflang` `fr`, `en`,
  `x-default` (page éditoriale : pas de `wo`, 302 vers `fr`).
- Aucune case non publiée n'apparaît ; une page de lieu sans case publiée montre « Indice publié à partir de 10
  annonces par case », jamais un chiffre.
- JSON-LD `Dataset` (licence CC BY 4.0, `distribution` CSV, `temporalCoverage`, `spatialCoverage`).
- Les nombres suivent la locale (séparateur des milliers, XOF sans décimale).

## Delta à produire

- [x] Pages de l'indice et de la méthode ; bloc de l'indice sur la page de lieu ; sitemap ; image de partage.
- [x] « Citer ce chiffre » : la phrase est construite depuis la case affichée (période, type, lieu, médiane, taille
      d'échantillon, licence), dans la locale de la page ; le bouton copie exactement la phrase affichée.
- [x] Brancher le brouillon des textes de lieu sur l'indice : `BrouillonDeTexteDeLieu::prixPublies()` (TCK-3027) rend
      aujourd'hui `null` ; il lit les cases **publiées** du dernier instantané du lieu (TCK-3031), jamais une case non
      publiée. Test : une case sous le seuil n'entre pas dans le prompt (ablation).
- [x] Tests : aucune case non publiée rendue ; message de seuil ; JSON-LD `Dataset` valide.

## Critères d'acceptation

- [x] AC1 — `/fr/price-index` rend les cases publiées de la dernière période, chacune avec sa taille d'échantillon.
- [x] AC2 — Une page de lieu sans case publiée affiche le message de seuil et aucun chiffre.
- [x] AC3 — Le JSON-LD `Dataset` porte la licence et le lien du CSV.
- [x] AC4 — La citation copiée d'une case est identique à la phrase affichée et nomme la licence ; aucune citation
      n'existe pour une case non publiée.

## Hors périmètre

- Une API publique documentée pour des tiers au-delà du CSV.

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

**Re-mesuré avant d'implémenter (2026-12-01)** — ce qui différait du ticket :

- L'API de TCK-3031 rend chaque case avec son lieu (`place.type/name/slug/city`), `meta.threshold` (10),
  `meta.window_days` (90), `meta.license` et `meta.period` (`AAAA-MM`, `null` sans publication). Le CSV commence par
  trois lignes `#` puis l'en-tête `period, method_version, place_type, city_slug, neighborhood_slug, place_name,
  contract, type_group, bedrooms, metric, currency, median, q1, q3, sample_size` — pas les colonnes de la maquette ;
  la page de méthode décrit ces colonnes-là (sans valeur inventée), et un test les confronte au contrôleur.
- Les cases ont aussi `bedrooms = null` (toutes tailles) à côté de 1 à 4 : les colonnes du tableau sont DÉRIVÉES des
  cases publiées (type × chambres, location puis vente au m²), jamais les cinq colonnes de la maquette.
- `llms-txt.ts` déclarait la section de l'indice éteinte (`disponible: false`) : allumée.
- `temporalCoverage` du `Dataset` : l'agent l'avait écrit `../AAAA-MM` (ouvert à gauche, forme que schema.org ne
  documente pas). Fermé par la session : l'API publie `meta.first_period` (premier mois servi,
  `PublicMarketIndexController::index`, test `test_la_derniere_periode_et_les_filtres`), et le JSON-LD écrit
  `AAAA-MM/AAAA-MM` (le dernier mois seul sans premier mois). Test API non joué en local (PostgreSQL injoignable).
- Les pages de l'indice sont des routes STATIQUES : le test de couverture du sitemap les exige dans
  `PAGES_STATIQUES_INDEXABLES` (`fr`, `en`) ; la source réservée `indice` reste vide (sinon double annonce).

**Fait.**

- `/[locale]/price-index` (maquette indice A + « Citer ce chiffre » de D) et `/[locale]/price-index/method` ;
  `fr`, `en`, `x-default` ; `/wo/price-index…` → 302 vers `/fr/…` dans `src/proxy.ts` (`estCheminDeLIndice`, ancré
  sur le segment) ; frontière de dictionnaire `price-index/layout.tsx`.
- Un SEUL filtre de publication côté front, `casesPubliees()` (`src/lib/indice/indice.ts`), au seuil que publie
  l'API : la page, le bloc des pages de lieu, la citation et l'image de partage passent par lui.
- Bloc de l'indice de la page de lieu (`BlocIndiceDuLieu`, l'emplacement de TCK-3028) : cases publiées du lieu, filtrées
  par le contrat et le type d'une déclinaison, absent en courte durée ; sans case publiée, le message de seuil et
  aucun chiffre ; API en panne : un message, la page reste.
- « Citer ce chiffre » : phrase construite côté serveur dans la locale (`phraseDeCitation`), le bouton copie la même
  chaîne ; choix de la case par le `Select` du design system.
- JSON-LD `Dataset` (licence, `distribution` CSV sur `urlApiPublique`, `temporalCoverage` `AAAA-MM/AAAA-MM`, omis sans
  période, `spatialCoverage` par ville) ; image de partage sans chiffre.
- API : `BrouillonDeTexteDeLieu::prixPublies()` lit les cases SERVIES (`scopeServie`) du lieu dans la dernière
  période servie de l'indice (la même que `GET /api/public/market-index`), jamais une case sous le seuil.

**Vérification.** Front : `npx vitest run` sur `src/lib/indice/__tests__/indice.test.ts`,
`src/components/public/indice/__tests__/surface-de-l-indice.test.tsx`, `PageDuLieu.test.tsx` (le bloc branché : lieu
demandé, case publiée rendue, absent en courte durée), `llms-et-cle-indexnow`, et les 14 classes qui lisent le proxy,
le sitemap ou les alternates (vertes) ; `sitemap-couverture` reste rouge EN LOCAL seulement, par les 4 pages et la
route dynamique des maquettes locales hors git (36 routes au lieu de 32) : le compte de 32 n'est donc pas vérifié
localement, l'équivalence « page statique indexable ⇔ sitemap » l'est ; `tsc --noEmit` propre ; ESLint propre. Ablations (restaurées par `cp`, md5 vérifié) : filtre
`casesPubliees` retiré → 8 rouges (page, bloc, citation) ; licence et distribution retirées du `Dataset` → 2 rouges ;
copie d'une autre chaîne → 1 rouge ; règle du proxy retirée → 2 rouges. **API : tests écrits
(`AdminPlaceTextTest`, deux cas), NON JOUÉS — PostgreSQL local injoignable ; ablation décrite, non exécutée** (retirer
`->servie()` doit faire rougir les deux).

**Relevé de fidélité du porteur (2026-12-01) : jauges, sélecteur de ville et bascule Location / Vente.**

- **Re-mesuré : la maquette A ne dessine AUCUNE jauge dans ses cases.** `Cellule` et les cartes du téléphone
  d'`IndiceA` sont du texte seul ; seule sa `Legende` porte le point et la barre (relevé au navigateur sur
  `indice/a?cadre=1` : 0 jauge dans les `td`/`dd`). La légende promettait donc des marques que les cases n'avaient
  pas : la livraison les met dans les cases, au bureau ET au téléphone (la légende s'affiche aux deux largeurs).
- **Échelle : par TABLEAU (une ville × un contrat)**, celle que le kit des maquettes définit (`echelleDe` : plus
  petit Q1 → plus grand Q3, 8 % de marge, « partagée par toutes les lignes d'un bloc »). Pas par colonne : avec les
  données de dev (une seule ligne, Dakar ville), chaque colonne n'aurait qu'une case et toutes les jauges rempliraient
  la largeur. Location et vente n'en partagent jamais une. L'échelle se calcule sur les cases déjà passées par
  `casesPubliees` : le Q3 d'une case sous le seuil ne déplace aucune jauge (test, ablation). Au téléphone, le `dd`
  a une largeur fixe, sinon l'axe changeait de longueur d'une ligne à l'autre (mesuré : 7 jauges à 118 px).
- **Sélection sans URL** : `SelectionDeLIndice` (îlot client) reçoit les tableaux rendus serveur et masque par
  `hidden` ceux qui ne sont pas choisis (`TabsContent keepMounted` pour les contrats) ; aucun paramètre n'entre dans
  l'URL, la canonique reste `/price-index` (mesuré après bascule : `location.href` inchangé). Tout est dans le HTML
  servi (test SSR : deux contrats, deux villes). « Citer ce chiffre » ne propose que les cases de la sélection, la
  case initiale étant le plus grand échantillon de celle-ci ; une ville sans vente ramène la bascule à la location.
- Vérifié au navigateur (dev, 9 cases de Dakar) à 1280 (tableau 1092/1092 px, sans défilement) et 360
  (`scrollWidth` 360, aucun élément ne déborde, montants en `whitespace-nowrap`). Ablations (restaurées par `cp`,
  md5 vérifié) : filtre retiré → 4 rouges ; jauge retirée → 2 ; `keepMounted` retiré → 3 ; citations non filtrées
  par la sélection → 1.

**Clôture (2026-12-01, vérifiée AC par AC avant la fusion de la PR #1732)** — AC1 : `surface-de-l-indice.test.tsx` (cases publiées, échantillon par case) et `/fr/price-index` en 200 avec `Dataset` ; AC2 : `PageDuLieu.test.tsx` (message de seuil, aucun chiffre) ; AC3 : `Dataset`/`DataDownload` dans le HTML, ablations licence et distribution (notes) ; AC4 : `indice.test.ts` (citation identique, aucune sous le seuil). `prixPublies()` : `AdminPlaceTextTest` + `PublicMarketIndexTest` joués le 2026-12-01 (43 verts) ; ablation de `->servie()` sur les cases → 2 rouges, restauré (md5).
