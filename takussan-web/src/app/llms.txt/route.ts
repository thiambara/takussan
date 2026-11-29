import { contenuDeLlmsTxt } from '@/lib/llms-txt';

/**
 * `/llms.txt` — TCK-3021 (ADR-0141 § 4). Contenu et pourquoi : `src/lib/llms-txt.ts`.
 *
 * Hors de la surface localisée : `.txt` est une extension de `EXTENSIONS_DE_FICHIERS`, le proxy ne
 * le préfixe d'aucune langue (ADR-0026 § 2). Rendu à la demande : les liens portent l'origine du
 * site, lue à l'exécution (`SITE_URL`, ADR-0069 § 3).
 */
export const dynamic = 'force-dynamic';

export function GET(): Response {
  return new Response(contenuDeLlmsTxt(), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
