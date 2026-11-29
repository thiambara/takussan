import { routeDuFichierDeSitemap } from '@/lib/route-fichier-de-sitemap';

/** `/sitemap-quartiers-et-villes.xml` — la source « quartiers-et-villes » de l'index de sitemaps (TCK-3021, `src/lib/sources-du-sitemap.ts`). */
export const dynamic = 'force-dynamic';

export const GET = routeDuFichierDeSitemap('quartiers-et-villes');
