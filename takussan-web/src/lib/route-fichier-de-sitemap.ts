import { resolveSitemap } from 'next/dist/build/webpack/loaders/metadata/resolve-route-data';

import { fichierDuSitemap } from '@/lib/sources-du-sitemap';

/**
 * Le GET d'un fichier de l'index de sitemaps — TCK-3021. Chaque source a son dossier,
 * `src/app/sitemap-{source}.xml/route.ts`, qui ne fait qu'appeler cette fabrique : une route
 * dynamique à la racine est interdite par `app/[locale]`, et un sitemap doit vivre à la racine pour
 * couvrir `/fr`, `/en` et `/wo` (cf. `cheminDuFichier`, `src/lib/sitemap.ts`).
 *
 * Le XML est celui que Next produisait pour `app/sitemap.ts` (`resolveSitemap`, le sérialiseur que
 * son chargeur de métadonnées appelle lui-même) : `xhtml:link` compris, URL déjà échappées par
 * `construireSitemap` (TCK-598). Le rang se lit dans `?n=` (absent : 1).
 *
 * 404 pour un rang au-delà du dernier (ou une source vide) ; **503 si la source est en panne** — un
 * `<urlset>` vide serait un fichier valide qui annonce faussement « plus rien ici ».
 */
export function routeDuFichierDeSitemap(nomDeSource: string): (requete: Request) => Promise<Response> {
  return async (requete) => {
    const n = new URL(requete.url).searchParams.get('n');
    const rang = n === null ? 1 : /^[1-9]\d*$/.test(n) ? Number(n) : Number.NaN;
    const resultat = await fichierDuSitemap(nomDeSource, rang);

    if (resultat === 'inconnu') return new Response(null, { status: 404 });
    if (resultat === 'indisponible') return new Response(null, { status: 503, headers: { 'Retry-After': '300' } });

    return new Response(resolveSitemap(resultat.entrees), {
      headers: { 'Content-Type': 'application/xml', 'Cache-Control': 'public, max-age=0, must-revalidate' },
    });
  };
}
