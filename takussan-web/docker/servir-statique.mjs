/**
 * Sert `/_next/static/**` depuis les `.br` et `.gz` de `compresser-statique.mjs` (TCK-4105), devant le
 * serveur de Next, qui garde tout le reste : pages, images, plages d'octets, fichiers sans variante.
 *
 * L'inventaire se lit une fois, au démarrage : l'image ne change pas en marche, et une requête ne
 * choisit jamais un chemin sur le disque — une URL absente de l'inventaire part à Next.
 *
 * Les dictionnaires (`/api/dictionnaire/**`, des textes publics au contenu immuable) passent ici aussi :
 * Next ne sait les servir qu'en gzip. Le premier demandé part de Next ; il est alors relu, compressé en
 * Brotli et gardé en mémoire pour les suivants.
 */
import { createReadStream, readdirSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';

const PREFIXE = '/_next/static/';
const DICTIONNAIRE = /^\/api\/dictionnaire\/[a-z]{2}\/[a-zA-Z0-9-]+\.[0-9a-f]{12}\.js$/;
const TYPES = {
  '.js': 'application/javascript; charset=UTF-8',
  '.css': 'text/css; charset=UTF-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=UTF-8',
  '.txt': 'text/plain; charset=UTF-8',
};

/** URL → variantes compressées présentes sur le disque. Vide si l'image n'a pas été compressée. */
export function inventaire(dossier) {
  const fichiers = new Map();
  let noms = [];
  try {
    noms = readdirSync(dossier, { recursive: true });
  } catch {
    return fichiers;
  }
  for (const nom of noms) {
    const suffixe = path.extname(nom);
    if (suffixe !== '.br' && suffixe !== '.gz') continue;
    const type = TYPES[path.extname(nom.slice(0, -3))];
    if (!type) continue;
    const url = PREFIXE + nom.slice(0, -3).split(path.sep).join('/');
    const chemin = path.join(dossier, nom);
    const variantes = fichiers.get(url) ?? { type };
    variantes[suffixe === '.br' ? 'br' : 'gzip'] = { chemin, taille: statSync(chemin).size };
    fichiers.set(url, variantes);
  }
  return fichiers;
}

/** L'encodage à servir : Brotli d'abord ; un `;q=0` est un refus. */
export function encodageChoisi(acceptes, variantes) {
  const admis = new Map(
    String(acceptes ?? '')
      .toLowerCase()
      .split(',')
      .map((part) => {
        const [nom, ...reste] = part.trim().split(';');
        const q = reste.map((r) => /^\s*q=([\d.]+)/.exec(r)?.[1]).find(Boolean);
        return [nom, q === undefined ? 1 : Number(q)];
      }),
  );
  return ['br', 'gzip'].find((e) => variantes[e] && (admis.get(e) ?? 0) > 0) ?? null;
}

const enBrotli = promisify(brotliCompress);

/** Relit `url` sur ce serveur et la garde en Brotli ; seule une réponse `immutable` est gardée. */
async function garderLeDictionnaire(url, port, gardes) {
  gardes.set(url, null);
  try {
    const reponse = await fetch(`http://127.0.0.1:${port}${url}`, { headers: { 'Accept-Encoding': 'identity' } });
    const corps = Buffer.from(await reponse.arrayBuffer());
    if (!reponse.ok || !reponse.headers.get('cache-control')?.includes('immutable')) throw new Error('non gardé');
    gardes.set(url, await enBrotli(corps, { params: { [constants.BROTLI_PARAM_SIZE_HINT]: corps.length } }));
  } catch {
    gardes.delete(url);
  }
}

const enTetesDe = (type, encodage, taille) => ({
  'Content-Type': type,
  'Content-Encoding': encodage,
  'Content-Length': taille,
  'Cache-Control': 'public, max-age=31536000, immutable',
  Vary: 'Accept-Encoding',
  'X-Content-Type-Options': 'nosniff',
});

/** Enveloppe l'écouteur de Next. */
export function devantNext(ecouteur, fichiers) {
  const dictionnaires = new Map();
  return (req, res) => {
    const lecture = req.method === 'GET' || req.method === 'HEAD';
    if (!lecture || req.headers.range) return ecouteur(req, res);
    const url = req.url?.split('?', 1)[0] ?? '';

    if (DICTIONNAIRE.test(url) && encodageChoisi(req.headers['accept-encoding'], { br: true })) {
      const garde = dictionnaires.get(url);
      if (garde) {
        res.writeHead(200, enTetesDe(TYPES['.js'], 'br', garde.length));
        return res.end(req.method === 'HEAD' ? undefined : garde);
      }
      if (garde === undefined) void garderLeDictionnaire(url, req.socket.localPort, dictionnaires);
      return ecouteur(req, res);
    }

    const variantes = url.startsWith(PREFIXE) ? fichiers.get(url) : undefined;
    const encodage = variantes ? encodageChoisi(req.headers['accept-encoding'], variantes) : null;
    if (!encodage) return ecouteur(req, res);

    const { chemin, taille } = variantes[encodage];
    res.writeHead(200, enTetesDe(variantes.type, encodage, taille));
    if (req.method === 'HEAD') return res.end();
    return createReadStream(chemin)
      .on('error', () => res.destroy())
      .pipe(res);
  };
}

/**
 * À appeler AVANT d'importer le `server.js` de Next : il crée son serveur par `http.createServer(écouteur)`,
 * lu au moment de l'appel. `smoke-web.sh` vérifie sur l'image qu'un morceau sort bien en Brotli : si une
 * version de Next crée son serveur autrement, rien ne casse, mais la garde rougit.
 */
export function brancher(dossier) {
  const fichiers = inventaire(dossier);
  if (fichiers.size === 0) return;
  const creer = http.createServer;
  http.createServer = (...args) => {
    const ecouteur = args.at(-1);
    return typeof ecouteur === 'function'
      ? creer(...args.slice(0, -1), devantNext(ecouteur, fichiers))
      : creer(...args);
  };
}
