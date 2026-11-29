---
id: TCK-3021
title: "Index de sitemaps, robots qui admettent les IA, llms.txt et IndexNow"
status: done
phase: P1
family: full
estimate: M
wave: 100
created: 2026-11-28
updated: 2026-11-28
depends_on: []
blocks: [TCK-3028, TCK-3029, TCK-3031]
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
tags: [seo, front, back, sitemap, robots, indexnow, decision-2026-11-28]
---
## Objectif utilisateur

Que chaque page publique soit découverte vite par tous les moteurs, y compris ceux des IA, et qu'un changement
d'annonce soit signalé sans attendre le prochain passage d'un robot ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 4).

## Contrat de données

- Existant : `GET /api/public/properties/sitemap` (`slug`, `updated_at`), `app/sitemap.ts` (un seul fichier,
  `force-dynamic`), `app/robots.ts` (une règle `User-agent: *`).
- Existant : le job `App\Jobs\Property\RevalidatePublicPropertyPage` (ADR-0052), qui connaît les slugs touchés après
  validation de la transaction.
- À créer côté API : `App\Services\Seo\IndexNow` (client HTTP vers `https://api.indexnow.org/indexnow`, lots de
  10 000 URL au plus), appelé par le job de revalidation ; config `services.indexnow.key` et
  `services.indexnow.enabled` (défaut `false`), `SITE_PUBLIC_ORIGIN` pour bâtir les URL des trois langues.

## Contraintes strictes (métier)

- **IndexNow ne part que de la production** : `enabled` faux par défaut, et une origine autre que
  `https://www.takussan.com` ne notifie jamais (la préproduction est en `noindex`).
- Le fichier de clé IndexNow est servi à la racine du front (`/{clé}.txt`), hors de la surface localisée (ADR-0026 § 2).
- `robots.txt` nomme explicitement, en `Allow: /`, GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-SearchBot,
  Claude-User, PerplexityBot, Google-Extended, Applebot, Applebot-Extended, CCBot ; les `Disallow` des segments non
  localisés s'appliquent à chacun.
- Le sitemap ne liste que des pages indexables (la garde `sitemap-couverture` s'applique à chaque fichier de l'index).

## Delta à produire

- [ ] Index de sitemaps (`generateSitemaps` ou équivalent) : biens, lieux, profils, pages statiques ; prévoir les
      entrées guides et indice (TCK-3029, TCK-3031) sans les remplir.
- [ ] `lastmod` sur chaque entrée qui a une date (profils : `updated_at` de l'API, à ajouter à la ressource du
      sitemap si absent).
- [ ] `robots.ts` : les règles nommées ci-dessus.
- [ ] `llms.txt` (route du front) : description du site, liens vers les guides, la méthode de l'indice, le sitemap.
- [ ] IndexNow côté API + clé servie côté front ; tests `IndexNowTest` (désactivé = aucun appel ; préproduction = aucun
      appel ; production = un appel avec les trois langues de chaque slug), `RevalidatePublicPropertyPageTest` étendu.
- [ ] Clés dans `.env.example` des deux côtés et action de déploiement (clé IndexNow générée et posée en production).

## Critères d'acceptation

- [ ] AC1 — `/sitemap.xml` est un index dont chaque fichier est un sitemap valide ; aucun fichier ne dépasse 50 000 URL.
- [ ] AC2 — `/robots.txt` contient un bloc par robot nommé, avec la ligne `Sitemap:` absolue.
- [ ] AC3 — Avec `enabled=false` ou une origine de préproduction, une modification de bien ne fait aucun appel
      sortant (prouvé par `Http::fake` + assertion de zéro requête) ; avec la production, un seul appel portant
      `/fr`, `/en` et `/wo` de la fiche.
- [ ] AC4 — `/llms.txt` répond 200 en `text/plain`.

## Hors périmètre

- La soumission à Search Console et Bing (actions de la phase F et TCK-3024).

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

Re-mesuré le 2026-11-28 ; ce qui différait du ticket :

- **`SITE_PUBLIC_ORIGIN` n'existe pas dans l'API**, et n'a pas été créée : `FRONTEND_URL` (`app.frontend_url`) porte
  déjà l'origine du site, `https://www.takussan.com` dans le gabarit de production. Une seconde clé de même valeur
  aurait dû être tenue en accord à la main. La garde d'origine compare exactement (barre finale près).
- **Le fichier de clé n'est pas `/{clé}.txt` mais `/indexnow-key.txt`**, désigné par `keyLocation` : une route
  dynamique à la racine côtoierait `app/[locale]` (Next refuse deux segments dynamiques de noms différents au même
  niveau). La documentation d'IndexNow (relue le 2026-11-28) admet tout nom désigné par `keyLocation` ; à la racine,
  il couvre tout l'hôte. Aucun changement du proxy : `.txt` et `.xml` sont dans `EXTENSIONS_DE_FICHIERS`.
- **Next 16.4 ne produit aucun index** avec `generateSitemaps` (il sert `/sitemap/{id}.xml`, et son
  `generateStaticParams` appellerait l'API au build) : `app/sitemap.ts` est SUPPRIMÉ, remplacé par
  `app/sitemap.xml/route.ts` (l'index) et un dossier par source, `app/sitemap-{source}.xml/route.ts`
  (`?n=2`… au-delà de 16 666 pages), sérialisés par le `resolveSitemap` de Next. Fichiers à la RACINE : un sitemap ne
  couvre que les URL de son dossier (sitemaps.org), et un dossier racine sans extension (`/sitemaps`) est refusé par
  `routing.test.ts` ; une route dynamique racine est interdite par `app/[locale]`. Les sources vivent dans
  `src/lib/sources-du-sitemap.ts`. Une source vide (guides, indice, réservées) ou en panne n'est pas dans l'index ;
  son fichier rend 404 ou 503, jamais un `<urlset>` vide.
- **`RevalidatePublicPropertyPageTest` n'existe pas** : les tests du job vivent dans
  `PropertyPublicCacheObserverTest` (inchangé, vert) ; ceux d'IndexNow dans `tests/Feature/Seo/IndexNowTest.php`.
- **`lastmod` des profils : pas `users.updated_at`**, qu'une connexion avance (`last_login_at`) — le publier
  dirait quand un agent se connecte. L'index sert `updated_at` = dernier bien public modifié du portefeuille (et,
  pour une agence, le plus tardif avec `agencies.updated_at`) : `App\Services\Seo\DatesDeProfil`.
- **« Lieux »** : la source reste celle de TCK-598 (`/properties?city=…`) ; les pages `/places` sont TCK-3028.
- **`llms.txt`** : les guides (TCK-3029, `/guides`) et l'indice (TCK-3032, `/price-index`, `/method`) y sont
  déclarés ÉTEINTS ; `llms-et-cle-indexnow.test.ts` rougit le jour où leur dossier de route existe sans eux.
- IndexNow ne lève pas sur un refus (journal `warning`) : lever rejouerait la revalidation sur un 429.
- Ablation AC3 (2026-11-28), garde par garde, restauration par `cp` + md5 : sans la garde `enabled`,
  `test_eteint_aucun_appel_meme_depuis_la_production` rougit ; sans la garde d'origine, trois cas rougissent
  (`allume_depuis_la_preproduction…`, `une_origine_voisine…`, `modifier_un_bien…`).

