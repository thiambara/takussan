---
titre: "Ouvrir la propriété Bing Webmaster Tools par import de la Search Console, et y soumettre le sitemap servi par www"
type: externe
tickets: [TCK-3024]
cles: []
creee: 2026-11-28
preview: sans-objet
production: a-faire
---

## Quoi faire

⚠ Étapes écrites d’après la documentation de Bing, non éprouvées : corriger ce fichier au premier passage.

[ADR-0141](../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 6 : Bing Webmaster
Tools à côté de la Search Console. **Préalable : la propriété Search Console de domaine est vérifiée**
([action Search Console](2026-11-19-search-console-et-sitemap.md), plan F1, étape 7).

1. `https://www.bing.com/webmasters` → se connecter avec le compte Google qui possède la propriété Search Console →
   *Import from Google Search Console* : la propriété et ses sitemaps sont repris, **sans autre vérification**.
2. Si l'import est refusé ou incomplet : *Add a site* → `https://www.takussan.com/`, vérification par enregistrement
   `CNAME` chez Cloudflare (la valeur que Bing affiche, **non proxifié**), jamais par fichier ou balise.
3. *Sitemaps* → vérifier, ou soumettre, `https://www.takussan.com/sitemap.xml`.
4. *Settings → IndexNow* : rien à faire si la clé de [l'action IndexNow](2026-11-28-cle-indexnow.md) est posée ;
   Bing lit la même clé.

La préproduction est en `noindex` par construction (TCK-926) : aucune propriété pour elle.

## Comment vérifier

- Bing Webmaster Tools montre `www.takussan.com` vérifié, et le sitemap à l'état *Success*, avec un nombre d'URL
  découvertes non nul.
- Si la vérification passe par `CNAME` : `dig +short CNAME <sous-domaine affiché par Bing>.takussan.com` rend
  `verify.bing.com`.
- Relevé à J+7 : *Search Performance* et *URL Inspection* sur une fiche de bien — l'URL est connue de Bing.

## Historique

- 2026-11-28 · preview · sans-objet · Claude (TCK-3024) · la préproduction est en `noindex` par construction (TCK-926)
