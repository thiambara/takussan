import { routeDuFichierDeSitemap } from '@/lib/route-fichier-de-sitemap';

/** `/sitemap-pages-statiques.xml` — la source « pages-statiques » de l'index de sitemaps (TCK-3021, `src/lib/sources-du-sitemap.ts`). */
export const dynamic = 'force-dynamic';

export const GET = routeDuFichierDeSitemap('pages-statiques');
