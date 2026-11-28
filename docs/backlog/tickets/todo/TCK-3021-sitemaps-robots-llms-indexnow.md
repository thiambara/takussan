---
id: TCK-3021
title: "Index de sitemaps, robots qui admettent les IA, llms.txt et IndexNow"
status: todo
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

_(à remplir par implementing-specs)_
