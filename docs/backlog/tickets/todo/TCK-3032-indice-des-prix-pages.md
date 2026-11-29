---
id: TCK-3032
title: "Pages de l'indice et de sa méthode, et bloc de l'indice sur les pages de lieu"
status: todo
phase: P1
family: front
estimate: M
wave: 100
created: 2026-11-28
updated: 2026-11-29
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

- [ ] Pages de l'indice et de la méthode ; bloc de l'indice sur la page de lieu ; sitemap ; image de partage.
- [ ] « Citer ce chiffre » : la phrase est construite depuis la case affichée (période, type, lieu, médiane, taille
      d'échantillon, licence), dans la locale de la page ; le bouton copie exactement la phrase affichée.
- [ ] Brancher le brouillon des textes de lieu sur l'indice : `BrouillonDeTexteDeLieu::prixPublies()` (TCK-3027) rend
      aujourd'hui `null` ; il lit les cases **publiées** du dernier instantané du lieu (TCK-3031), jamais une case non
      publiée. Test : une case sous le seuil n'entre pas dans le prompt (ablation).
- [ ] Tests : aucune case non publiée rendue ; message de seuil ; JSON-LD `Dataset` valide.

## Critères d'acceptation

- [ ] AC1 — `/fr/price-index` rend les cases publiées de la dernière période, chacune avec sa taille d'échantillon.
- [ ] AC2 — Une page de lieu sans case publiée affiche le message de seuil et aucun chiffre.
- [ ] AC3 — Le JSON-LD `Dataset` porte la licence et le lien du CSV.
- [ ] AC4 — La citation copiée d'une case est identique à la phrase affichée et nomme la licence ; aucune citation
      n'existe pour une case non publiée.

## Hors périmètre

- Une API publique documentée pour des tiers au-delà du CSV.

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

_(à remplir par implementing-specs)_
