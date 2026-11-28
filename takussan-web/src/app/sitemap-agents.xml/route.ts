import { routeDuFichierDeSitemap } from '@/lib/route-fichier-de-sitemap';

/** `/sitemap-agents.xml` — la source « agents » de l'index de sitemaps (TCK-3021, `src/lib/sources-du-sitemap.ts`). */
export const dynamic = 'force-dynamic';

export const GET = routeDuFichierDeSitemap('agents');
