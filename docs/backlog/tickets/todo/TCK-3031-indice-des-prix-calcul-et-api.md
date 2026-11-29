---
id: TCK-3031
title: "Indice Takussan des prix demandés : instantané mensuel, API publique et CSV sous CC BY"
status: todo
phase: P1
family: back
estimate: L
wave: 100
created: 2026-11-28
updated: 2026-11-28
depends_on: [TCK-3021, TCK-3026]
blocks: [TCK-3032]
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models:
    - "docs/models-spec.md#138-marketindexsnapshot-"
    - "docs/models-spec.md#26-propertypricehistory-"
tags: [seo, back, indice, donnees, decision-2026-11-28]
---
## Objectif utilisateur

Que quiconque — visiteur, journaliste, moteur d'IA — puisse savoir ce que coûte un logement à Mermoz ou à Saly, d'après
de vraies annonces, avec une méthode qu'il peut lire et une licence qui lui permet de citer ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 3).

## Contrat de données

- Migration `create_market_index_snapshots_table`, modèle `App\Models\MarketIndexSnapshot` (spec).
- Service `App\Services\Market\IndiceDesPrix` : pour un mois, les annonces en XOF en ligne à un moment des 90 jours
  qui précèdent la fin du mois (historique des prix `PropertyPriceHistory` et dates de mise en ligne — **à mesurer** :
  comment reconstituer « en ligne à un moment de la fenêtre » ; repli argumenté sinon), à leur dernier prix de la
  fenêtre ; location `rent` en loyer mensuel (annuel ÷ 12), vente en prix au m² (surface > 0) ; types regroupés et
  chambres (spec) ; exclusion IQR ; médiane, Q1, Q3 ; `is_published = sample_size >= 10`.
- Commande `market-index:snapshot {--period=}`, planifiée le 1ᵉʳ de chaque mois (heure de Dakar), idempotente : une
  case déjà écrite pour `(période, version)` ne se réécrit pas.
- `GET /api/public/market-index` (dernière période, cases publiées, filtrable par lieu, contrat, type) ;
  `GET /api/public/market-index/history?place=…` (séries) ; `GET /api/public/market-index.csv` (toutes les cases
  publiées, licence en en-tête du fichier) — `PublicMarketIndexController`.
- Notification IndexNow des pages de l'indice à la publication d'un instantané (TCK-3021).

## Contraintes strictes (métier)

- Le Radar n'entre jamais dans le calcul (ADR-0077) ; seules les annonces publiées sur Takussan.
- Une case non publiée ne sort jamais de l'API publique (ni chiffre, ni taille d'échantillon).
- La version de méthode est rendue avec chaque case.

## Delta à produire

- [ ] Migration, modèle, factory, service, commande planifiée, contrôleur, routes.
- [ ] Tests `IndiceDesPrixTest` : médiane et quartiles d'un jeu connu ; exclusion IQR ; annuel ÷ 12 ; courte durée
      exclue ; devise ≠ XOF exclue ; seuil 10 ; idempotence ; `PublicMarketIndexTest` : aucune case non publiée ;
      CSV avec licence.

## Critères d'acceptation

- [ ] AC1 — Sur un jeu de 12 loyers connus d'appartements 2 chambres à Mermoz, l'instantané rend la médiane, Q1 et Q3
      attendus, une valeur aberrante exclue.
- [ ] AC2 — Avec 9 annonces, la case est écrite non publiée et absente de l'API et du CSV.
- [ ] AC3 — Relancer la commande pour un mois déjà figé ne modifie aucune ligne.

## Hors périmètre

- Les pages du front (TCK-3032) ; les compteurs du Radar (TCK-2434).

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

_(à remplir par implementing-specs)_
