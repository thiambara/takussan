import { absolu, dernierLastModified, xmlDeLIndex } from '@/lib/sitemap';
import { fichiersDuSitemap } from '@/lib/sources-du-sitemap';

/**
 * `/sitemap.xml` — l'INDEX de sitemaps (TCK-3021, ADR-0141 § 4 ; avant : un seul fichier, TCK-431).
 *
 * Un fichier par source et par tranche de `PAGES_PAR_FICHIER` pages, servi par
 * `src/app/sitemap-{source}.xml/route.ts` (`cheminDuFichier`). Une source vide ou en panne n'y figure pas (la panne est
 * écrite au journal par `lirePagesDeLaSource`).
 *
 * ⚠ Un route handler et non `app/sitemap.ts` + `generateSitemaps` : sous Next 16.4, ce dernier
 * sert `/sitemap/{id}.xml` et ne produit AUCUN index à `/sitemap.xml`
 * (`next-metadata-route-loader.js`, `getDynamicSitemapRouteCode`) — et son `generateStaticParams`
 * appellerait l'API au build. Le dossier `sitemap.xml` porte une extension : le proxy ne le
 * préfixe d'aucune langue, comme avant (`robots.test.ts`).
 *
 * Rendu à la demande : l'origine du site se lit à l'exécution (`SITE_URL`, ADR-0069 § 3) ; les
 * données de l'API sont, elles, en cache une heure.
 */
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const fichiers = await fichiersDuSitemap();

  const xml = xmlDeLIndex(
    fichiers.map(({ chemin, entrees }) => {
      const lastModified = dernierLastModified(entrees);
      return { loc: absolu(chemin), ...(lastModified ? { lastModified } : {}) };
    }),
  );

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml',
      'Cache-Control': 'public, max-age=0, must-revalidate',
    },
  });
}
