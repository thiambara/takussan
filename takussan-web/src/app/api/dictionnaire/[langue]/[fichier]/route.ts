import { isLocale } from '@/i18n/config';
import { scriptDuDictionnaire } from '@/i18n/dictionnaire-reference';
import { dictionnaireServi, nomDeFichier, type Frontiere } from '@/i18n/messages';
import table from '@/i18n/namespaces.json';
import { loadMessages } from '@/i18n/request';
import { segmentAmont } from '@/lib/segments-amont';

/**
 * Le dictionnaire d'une frontière, en script (TCK-4105) : `/api/dictionnaire/fr/app-leases.<empreinte>.js`.
 *
 * Public par nature (les textes de l'interface, aucune donnée) : ni jeton, ni cookie. L'empreinte suit
 * le contenu, donc `immutable`. Une empreinte d'un AUTRE déploiement (page ouverte pendant une mise en
 * ligne) reçoit les textes d'aujourd'hui sous l'URL demandée, sans les mettre en cache : un 404
 * laisserait cette page sans interactivité.
 *
 * Rendu en clair : Next retire tout `Content-Encoding` posé par une route (`send-response.js`) et compresse
 * lui-même en gzip. Le Brotli est posé devant lui, par `docker/servir-statique.mjs`.
 */
const FRONTIERES = new Map(
  (Object.keys(table.frontieres) as Frontiere[]).map((f) => [nomDeFichier(f), f] as const),
);

export async function GET(
  _requete: Request,
  { params }: { params: Promise<{ langue: string; fichier: string }> },
): Promise<Response> {
  const langue = segmentAmont((await params).langue);
  const fichier = segmentAmont((await params).fichier);
  if (langue === null || fichier === null) return new Response(null, { status: 400 });
  const lu = /^([a-zA-Z0-9-]+)\.[0-9a-f]{12}\.js$/.exec(fichier);
  const frontiere = lu ? FRONTIERES.get(lu[1] ?? '') : undefined;
  if (!isLocale(langue) || !frontiere) return new Response(null, { status: 404 });

  const { url, messages } = dictionnaireServi(langue, frontiere, await loadMessages(langue));
  const demandee = `/api/dictionnaire/${langue}/${fichier}`;
  return new Response(scriptDuDictionnaire(demandee, messages), {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': demandee === url ? 'public, max-age=31536000, immutable' : 'no-store',
    },
  });
}
