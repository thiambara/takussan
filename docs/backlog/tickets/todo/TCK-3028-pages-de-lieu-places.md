---
id: TCK-3028
title: "Pages de lieu /places : ville, quartier, contrat, type — indexation à seuil et redirection des anciennes URL"
status: todo
phase: P1
family: front
estimate: L
wave: 100
created: 2026-11-28
updated: 2026-11-29
depends_on: [TCK-3020, TCK-3021, TCK-3023, TCK-3026]
blocks: [TCK-3032]
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
tags: [seo, front, places, decision-2026-11-28]
---
## Objectif utilisateur

Que quelqu'un qui cherche « appartement à louer Mermoz » arrive sur une page qui parle de Mermoz — son texte, ses
prix, ses annonces, ses agences — et puisse y rester pour chercher ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 1, § 2).

## Contrat de données

Endpoints de TCK-3026 (`/api/public/places/…`), recherche publique existante pour les annonces du lieu, indice de
TCK-3031 quand il existe (bloc absent sinon), constructeurs JSON-LD de TCK-3020, générateur d'images de TCK-3023.

## Direction UX / Artistique

**Maquettes retenues par le porteur le 2026-11-29** (Q13, Q14), qui font foi (ADR-0106) :

- **Quartier — A, « Le guide d'abord »** (`quartier.tsx`, `QuartierA`, route de maquette `quartier/a`) : le texte signé
  et la photo ouvrent la page ; compteurs et indice dans une colonne à côté (au bureau) ; les annonces ensuite. Au
  téléphone, le texte se replie sous « Lire la suite ». Ses **trois états** sont à tenir : complet, sans annonce
  (texte seul), indice non publiable.
- **Ville — A, « Le guide d'abord, quartiers en tuiles »** (`ville.tsx`, `VilleA`, `ville/a`) : dérivée du quartier A ;
  texte et indice en tête, puis la grille des quartiers en tuiles photo (annonces, loyer d'un 2 chambres quand
  l'indice le publie). États : complet, indice non publiable.

Les maquettes sont **locales, hors git** (`.git/info/exclude`) : sur le poste du porteur, `takussan-web/src/app/[locale]/(public)/playground/maquettes-seo/`, servies sous
`/fr/playground/maquettes-seo/<page>/<approche>?vue=double` (téléphone 390 et bureau côte à côte). Elles sont la
référence de fidélité, relevée à 360 et 1280 ; leur code n'est **jamais copié tel quel** (textes en dur, données
fictives) : le gabarit passe par next-intl, les primitives du design system et les données réelles.

Intention : une page de lieu est d'abord un guide du lieu, puis une liste ; au téléphone, le texte se replie sous un
« Lire la suite » pour laisser les annonces au premier écran ; les compteurs mènent aux déclinaisons par contrat et
type.

## Contraintes strictes (métier)

- Chemins : `/{langue}/places/{ville}[/{quartier}][/{contrat}[/{type}]]`, segments en anglais ; un segment
  inconnu = 404 ; un quartier fusionné = 301 vers sa cible.
- Indexation : page de lieu `index` si `indexable`, page à facettes si `indexable_facets` la contient ; sinon
  `noindex, follow`, absente du sitemap. Canonique sans paramètre de pagination ou de tri hors de la page 1 comme
  aujourd'hui sur `/properties`.
- Anciennes URL : `/properties?city=…[&location=…][&contract_type=…][&type=…]` sans autre filtre → 301 vers le
  chemin ; avec d'autres filtres → reste, `noindex`, canonique vers le chemin du lieu. Les liens internes (fil
  d'Ariane de la fiche, tuiles de quartier de l'accueil, `QuartiersDeLaVille`) visent les nouveaux chemins.
- `hreflang` des trois langues (l'interface est traduite) ; sous `/wo`, le texte du lieu s'affiche en français.
- Rendu serveur complet (annonces dans le HTML), cache de données comme TCK-3019.
- Les gardes existantes (`sitemap-couverture`, `canonique-de-chaque-page`, `noindex-des-passages-interdits`)
  couvrent les nouvelles routes.

## Delta à produire

- [ ] Routes et gabarit des pages de lieu ; JSON-LD (`Place`, `BreadcrumbList`, `ItemList`) ; image de partage.
- [ ] Redirections des anciennes URL ; mise à jour des liens internes.
- [ ] Sitemap des lieux branché sur `GET /api/public/places`.
- [ ] Tests : chaque forme de chemin ; 404 sur segment inconnu ; 301 fusion et ancienne URL ; `noindex` sous les
      seuils ; texte `fr` sous `/wo` ; gardes étendues.

## Critères d'acceptation

- [ ] AC1 — `/fr/properties?city=Dakar&location=Mermoz` rend 301 vers `/fr/places/dakar/mermoz`.
- [ ] AC2 — `/fr/places/dakar/mermoz/rent/apartment` avec 4 annonces est `noindex` et absente du sitemap ; avec 5, elle
      est indexable et présente.
- [ ] AC3 — Le HTML servi sans JavaScript contient le texte du lieu et les annonces.
- [ ] AC4 — Les gardes de couverture du sitemap et de canonique sont vertes et parcourent les routes `/places`.

## Hors périmètre

- Le bloc de l'indice au-delà de son emplacement (TCK-3032).

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

_(à remplir par implementing-specs)_
