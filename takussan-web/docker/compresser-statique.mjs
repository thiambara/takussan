/**
 * Compresse `.next/static` UNE fois, à la construction de l'image (TCK-4105) : un `.br` (Brotli 11) et
 * un `.gz` (niveau 9) à côté de chaque fichier de texte. `servir-statique.mjs` les sert tels quels.
 *
 * Sans lui, Next compresse chaque réponse à la volée, en gzip seul. Mesuré le 2027-01-02 sur ce build :
 * la feuille de style fait 72,1 Ko en gzip et 51,9 Ko en Brotli.
 *
 * Usage : `node docker/compresser-statique.mjs <dossier>`, après `next build`.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const enBrotli = promisify(brotliCompress);
const enGzip = promisify(gzip);

/** Les polices `woff2` et les images sont déjà compressées. */
const TEXTE = /\.(?:js|css|svg|json|txt)$/;
/** Sous cette taille, l'en-tête `Content-Encoding` coûte plus que ce que la compression rend. */
const MINIMUM = 512;

const dossier = process.argv[2];
if (!dossier) {
  console.error('Usage : node docker/compresser-statique.mjs <dossier>');
  process.exit(2);
}

const fichiers = (await readdir(dossier, { recursive: true })).filter((f) => TEXTE.test(f));
if (fichiers.length === 0) {
  console.error(`✗ compresser-statique : aucun fichier de texte dans ${dossier}.`);
  process.exit(2);
}

let brut = 0;
let compresse = 0;
async function ouvrier(file) {
  for (let f = file.pop(); f !== undefined; f = file.pop()) {
    const chemin = path.join(dossier, f);
    const contenu = await readFile(chemin);
    if (contenu.length < MINIMUM) continue;
    const [br, gz] = await Promise.all([
      enBrotli(contenu, {
        params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: contenu.length },
      }),
      enGzip(contenu, { level: 9 }),
    ]);
    await Promise.all([writeFile(`${chemin}.br`, br), writeFile(`${chemin}.gz`, gz)]);
    brut += contenu.length;
    compresse += br.length;
  }
}

const file = [...fichiers];
await Promise.all(Array.from({ length: availableParallelism() }, () => ouvrier(file)));
console.log(`✓ compresser-statique : ${fichiers.length} fichiers, ${(brut / 1e6).toFixed(1)} Mo → ${(compresse / 1e6).toFixed(1)} Mo en Brotli.`);
