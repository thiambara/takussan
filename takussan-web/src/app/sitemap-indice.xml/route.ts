import { routeDuFichierDeSitemap } from '@/lib/route-fichier-de-sitemap';

/** `/sitemap-indice.xml` — la source « indice » de l'index de sitemaps (TCK-3021, `src/lib/sources-du-sitemap.ts`). */
export const dynamic = 'force-dynamic';

export const GET = routeDuFichierDeSitemap('indice');
