import { routeDuFichierDeSitemap } from '@/lib/route-fichier-de-sitemap';

/** `/sitemap-guides.xml` — la source « guides » de l'index de sitemaps (TCK-3021, `src/lib/sources-du-sitemap.ts`). */
export const dynamic = 'force-dynamic';

export const GET = routeDuFichierDeSitemap('guides');
