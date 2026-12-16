#!/usr/bin/env node
// Régénère tout ce qui dérive de la palette de `src/app/globals.css` (ADR-0145, TCK-3092) :
//
//   · `src/lib/palette-de-la-charte.ts` — le module que lisent le manifeste, le service worker, l'image de partage
//     et les tables de contraste des tests ;
//   · les icônes du site — `src/app/icon.svg`, `src/app/apple-icon.png`, `src/app/favicon.ico`,
//     `public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` ;
//   · les blocs engendrés de `docs/design-guidelines.md` (par `scripts/check-palette-documentee.mjs --ecrire`).
//
// Usage (depuis `takussan-web/`) :
//   npm run gen:palette                 # (ré)écrit tout
//   npm run gen:palette -- --report     # n'écrit rien : liste les COMMENTAIRES qui citent une valeur de la palette
//
// Ce qui le vérifie : `src/lib/__tests__/palette-de-la-charte.test.ts` (suite du front) et
// `scripts/check-palette-documentee.mjs` (Repo CI). Changer la palette = éditer `globals.css`, lancer ceci,
// commiter le tout.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  copies,
  ecrireIco,
  estUneMaquette,
  FAVICON,
  lirePalette,
  motifsDeCopie,
  RASTERS,
  rendreIconeSvg,
  rendreModule,
  SOURCES_ADMISES,
  texteAJuger,
} from './palette/palette.mjs';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');
const palette = lirePalette(readFileSync(join(WEB, 'src/app/globals.css'), 'utf8'));

function fichiers(rep) {
  return readdirSync(rep).flatMap((nom) => {
    const chemin = join(rep, nom);
    if (statSync(chemin).isDirectory()) return nom === 'node_modules' ? [] : fichiers(chemin);
    return /\.(tsx?|css|mjs)$/.test(nom) ? [chemin] : [];
  });
}

if (process.argv.includes('--report')) {
  const motifs = motifsDeCopie(palette);
  let total = 0;
  for (const chemin of fichiers(join(WEB, 'src'))) {
    const rel = relative(WEB, chemin);
    if (SOURCES_ADMISES.includes(rel) || estUneMaquette(rel)) continue;
    for (const c of copies(texteAJuger(rel, readFileSync(chemin, 'utf8')), motifs, { dans: 'commentaires' })) {
      console.log(`${rel}:${c.ligne}  ${c.hex}  ${c.extrait}`);
      total += 1;
    }
  }
  console.log(
    `\n${total} mention(s) d'une valeur de la palette courante dans des commentaires. Ce sont des relevés datés : ` +
      'une nouvelle palette ne les fait pas rougir, elle les périme.',
  );
  process.exit(0);
}

const ecrire = (rel, contenu) => {
  writeFileSync(join(WEB, rel), contenu);
  console.log(`✓ ${rel}`);
};

ecrire('src/lib/palette-de-la-charte.ts', rendreModule(palette));
ecrire('src/app/icon.svg', rendreIconeSvg(palette));

const { default: sharp } = await import('sharp');
const png = (tuile, cote, alpha) => {
  let image = sharp(Buffer.from(rendreIconeSvg(palette, { tuile, taille: cote })));
  if (!alpha) image = image.flatten({ background: palette.clair.foreground });
  return image.png({ compressionLevel: 9 }).toBuffer();
};
for (const { chemin, tuile, cote, alpha } of RASTERS) ecrire(chemin, await png(tuile, cote, alpha));
const entrees = [];
for (const cote of FAVICON.cotes) entrees.push({ cote, png: await png(FAVICON.tuile, cote, true) });
ecrire(FAVICON.chemin, ecrireIco(entrees));

const doc = spawnSync(process.execPath, [join(WEB, '..', 'scripts', 'check-palette-documentee.mjs'), '--ecrire'], {
  stdio: 'inherit',
});
process.exit(doc.status ?? 1);
