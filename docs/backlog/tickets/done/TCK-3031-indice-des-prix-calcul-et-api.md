---
id: TCK-3031
title: "Indice Takussan des prix demandés : instantané mensuel, API publique et CSV sous CC BY"
status: done
phase: P1
family: back
estimate: L
wave: 100
created: 2026-11-28
updated: 2026-12-01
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

- [x] Migration, modèle, factory, service, commande planifiée, contrôleur, routes.
- [x] Tests `IndiceDesPrixTest` : médiane et quartiles d'un jeu connu ; exclusion IQR ; annuel ÷ 12 ; courte durée
      exclue ; devise ≠ XOF exclue ; seuil 10 ; idempotence ; `PublicMarketIndexTest` : aucune case non publiée ;
      CSV avec licence.

## Critères d'acceptation

- [x] AC1 — Sur un jeu de 12 loyers connus d'appartements 2 chambres à Mermoz, l'instantané rend la médiane, Q1 et Q3
      attendus, une valeur aberrante exclue.
- [x] AC2 — Avec 9 annonces, la case est écrite non publiée et absente de l'API et du CSV.
- [x] AC3 — Relancer la commande pour un mois déjà figé ne modifie aucune ligne.

## Hors périmètre

- Les pages du front (TCK-3032) ; les compteurs du Radar (TCK-2434).

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Décision du porteur du 2026-11-29 (Q17 (a))

Un bien publié sur Takussan pour un annonceur du Radar, avec son accord, **compte** dans l'indice comme toute annonce
publiée ; aucune table `radar_*` n'est lue, et une révocation le retire des mois non figés. Le comportement livré
est celui-là : rien à changer au code. Écrit dans [ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 3.

## Notes d'implémentation

### Re-mesuré (2026-11-28)

- **Aucune table ne date les passages en ligne.** `published_at` est réécrit à CHAQUE `publish()` (`PropertyController`,
  même si le bien est déjà en ligne) et effacé par la dépublication, l'archivage (`PropertyPublication`) et le verrou de
  modération ; `left_public_at` (TCK-3022) date la DERNIÈRE sortie de `scopePublic` et s'efface au retour ; la
  suspension d'agence ne date rien. La reprise de TCK-3022 a posé `left_public_at = updated_at` sur les biens loués,
  vendus, archivés, indisponibles, en maintenance — une borne haute.
- Base de dev (582 biens, migration TCK-3022 pas encore jouée dessus, reprise simulée) : 147 en ligne ; 178 que la reprise
  daterait (131 loués, 18 vendus, 15 en maintenance, 10 archivés, 4 indisponibles), tous `published_at` posé et
  `public` ; 196 `available`/`public`/publiés hors ligne (tous `is_test`, agence active) ; 582 en XOF ; **0 bien publié par le Radar** ;
  328 lignes de `property_price_histories` ; 0 adresse de bien sans `geo_city_id`.
- `bedrooms` : la spec dit `null` = toutes chambres. Il y a donc une case `null` PLUS une case par tranche (1, 2, 3, 4+)
  pour la location d'`apartment` et de `house` ; `null` seule ailleurs.

### La règle retenue (écrite dans le docblock de `IndiceDesPrix`)

Fenêtre `[fin − 90 j, fin[`, `fin` = minuit (Dakar) du 1ᵉʳ du mois suivant. Un bien entre si : pas de test, XOF, non
supprimé, `published_at` posé et `< fin`, ET (en ligne maintenant — `scopePublic` composé — OU `left_public_at >= début`).
Prix : instant de référence `min(fin, left_public_at)` ; `old_price` du premier `PropertyPriceHistory` daté `>=` cet
instant, sinon le prix actuel.

**Limites, dans le sens du sous-compte** : un bien dépublié, rendu privé (passe par `unpublish`), archivé, masqué par
la modération ou retiré par la révocation du Radar (tous effacent `published_at`) ; un bien
republié après `fin` ; un bien d'agence suspendue depuis ; un bien supprimé. **Ce qu'elle compte à tort** : un bien en
ligne aujourd'hui, sorti avant la fenêtre puis revenu après elle (un seul passage daté) ; un bien que la reprise de
TCK-3022 a daté après la fenêtre alors qu'il en était sorti avant. Contrat, type, période, chambres, surface et lieu sont
ceux d'aujourd'hui : seul le prix a un historique.

Quantiles continus (définition de `percentile_cont`), calculés en PHP ; IQR sur l'échantillon brut, médiane/Q1/Q3 publiés
recalculés sur les retenues ; `sample_size` = retenues.

### Décisions

- **Radar** : aucune table `radar_*` n'est lue ; un bien publié pour un annonceur par `RadarPublisher` (en ligne sur
  Takussan, `metadata.radar_listing_id`) COMPTE ; sa révocation (`AdvertiserRevocation::retireProperties`, les deux
  branches effacent `published_at`) le sort de tout mois non encore figé. Épinglé par un test. L'exclure est un filtre d'une ligne.
- **Quartier sans page** (en attente, refusé, fusionné) : la case est écrite, jamais servie — `MarketIndexSnapshot::scopeServie()`,
  seul prédicat des trois lectures, exige `is_published` et une ville ou un quartier approuvé non fusionné.
- **Idempotence au niveau du mois** : un mois qui a une case pour la version courante n'est plus calculé (verrou consultatif
  de transaction, puis `insertOrIgnore` en ceinture). Un mois sans aucune case (aucune annonce) n'est pas figé : un rejeu
  manuel d'un mois passé le calculerait sur l'état du jour.
- `--period` refuse le mois en cours et les mois futurs (code 2). Planifiée le 1ᵉʳ à 02:30 (Dakar).
- IndexNow : `/fr/price-index` et `/en/price-index`, après validation, seulement si une case publiée a été écrite.
- `place` = chemin public du lieu (`dakar`, `dakar/mermoz`), résolu par `SlugPublicDeLieu` ; inconnu → 404 ; quartier
  fusionné → sa cible. « Dernière période » = la plus récente qui a une case SERVIE dans tout l'indice, prise AVANT les
  filtres : un lieu sans case ce mois-ci rend une liste vide, jamais son mois précédent présenté comme courant (testé).
- Cache : `public;max_age=300;etag` sur les trois routes ; un 404 sort en `no-cache, private` (mesuré).
- Réutilisés : `CompteursDuLieu::contrats()` / `typesRegroupes()`, `PlaceText::TYPE_*` / `typeDe()`, `SlugPublicDeLieu`
  — rien d'extrait, ils l'étaient tels quels. Commande : `App\Console\Commands\SnapshotMarketIndex`. Validation :
  `App\Http\Requests\Public\MarketIndexRequest`.

### Ablations

- `scopeServie()` sans `is_published` → AC2 et « dernière période » rouges ; restauré, md5 identique.
- `figer()` sans la garde du mois figé → AC3 rouge (lignes différentes) ; restauré, md5 identique.
- `scopeServie()` sans `status = approved`, puis sans `merged_into_id IS NULL` → le test du quartier sans page rouge
  chaque fois ; restauré, md5 identique.

**Clôture (2026-12-01, vérifiée AC par AC avant la fusion de la PR #1731)** — AC1 `IndiceDesPrixTest::test_ac1_mediane_et_quartiles_d_un_jeu_connu_une_valeur_aberrante_exclue` ; AC2 `…::test_le_seuil_de_dix_annonces_retenues_apres_exclusion` et l'ablation de `scopeServie()` (notes) ; AC3 `…::test_ac3_relancer_un_mois_fige_ne_modifie_aucune_ligne`.
