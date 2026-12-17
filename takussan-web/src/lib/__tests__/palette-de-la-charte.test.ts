// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import {
  canaux,
  copies,
  echantillons,
  estUneMaquette,
  FAVICON,
  lireIco,
  lirePalette,
  motifsDeCopie,
  RASTERS,
  REGENERER,
  rendreIconeSvg,
  rendreModule,
  SOURCES_ADMISES,
  texteAJuger,
} from '../../../scripts/palette/palette.mjs';
import { PALETTE_CLAIRE, PALETTE_SOMBRE } from '../palette-de-la-charte';

/**
 * La palette a une seule source, les deux blocs de jetons de `src/app/globals.css` (ADR-0145, TCK-3092).
 *
 * Ce que ce fichier garde, et que rien d'autre ne voit :
 *   1. le module engendré `palette-de-la-charte.ts` et `icon.svg` sont ceux que rend la palette courante ;
 *   2. les icônes raster portent les couleurs des jetons, pixel échantillonné par pixel échantillonné (pas à
 *      l'octet : libvips ne rend pas les mêmes octets sur macOS et sur le runner Linux) ;
 *   3. aucune valeur de la palette n'est recopiée dans le code — commentaires exceptés, qui sont des relevés datés.
 *
 * Un rouge ici après un changement de `globals.css` se corrige par une commande, jamais à la main :
 *   cd takussan-web && npm run gen:palette
 */

const RACINE = process.cwd();
const lire = (relatif: string) => readFileSync(join(RACINE, relatif), 'utf8');
const palette = lirePalette(lire('src/app/globals.css'));

interface Echantillon {
  quoi: string;
  jeton: string | null;
  x: number;
  y: number;
}

/** Les écarts entre une image et les jetons qu'elle doit porter. */
async function ecartsDeLImage(octets: Buffer, tuile: string, cote: number): Promise<string[]> {
  const { data, info } = await sharp(octets).raw().toBuffer({ resolveWithObject: true });
  const ecarts: string[] = [];
  if (info.width !== cote || info.height !== cote) ecarts.push(`taille ${info.width}×${info.height}, attendu ${cote}×${cote}`);
  for (const { quoi, jeton, x, y } of echantillons(tuile, cote) as Echantillon[]) {
    const i = (y * info.width + x) * info.channels;
    const pixel = [...data.subarray(i, i + info.channels)];
    if (jeton === null) {
      if (info.channels !== 4 || pixel[3] !== 0) ecarts.push(`${quoi} (${x}, ${y}) devrait être transparent : ${pixel.join(',')}`);
      continue;
    }
    const attendu = canaux(palette.clair[jeton]);
    const loin = attendu.some((c: number, k: number) => Math.abs(c - pixel[k]) > 3) || (info.channels === 4 && pixel[3] < 252);
    if (loin) ecarts.push(`${quoi} (${x}, ${y}) vaut ${pixel.join(',')}, attendu --${jeton} ${palette.clair[jeton]}`);
  }
  return ecarts;
}

describe('le module engendré et les icônes suivent globals.css', () => {
  it('palette-de-la-charte.ts est celui que rend la palette courante', () => {
    expect(lire('src/lib/palette-de-la-charte.ts'), `module périmé → ${REGENERER}`).toBe(rendreModule(palette));
    // Et ce que le code importe est bien ce texte-là.
    expect(PALETTE_CLAIRE).toEqual(palette.clair);
    expect(PALETTE_SOMBRE).toEqual(palette.sombre);
  });

  it('icon.svg est celui que rend la palette courante', () => {
    expect(lire('src/app/icon.svg'), `icon.svg périmé → ${REGENERER}`).toBe(rendreIconeSvg(palette));
  });

  it.each(RASTERS.map((r: { chemin: string }) => [r.chemin, r]))(
    '%s porte la tuile, le toit et les rayons aux couleurs des jetons',
    async (_chemin, r) => {
      const { chemin, tuile, cote, alpha } = r as (typeof RASTERS)[number];
      const octets = readFileSync(join(RACINE, chemin));
      const ecarts = await ecartsDeLImage(octets, tuile, cote);
      expect((await sharp(octets).metadata()).hasAlpha, 'canal alpha').toBe(alpha);
      expect(ecarts, `${chemin} périmé → ${REGENERER}`).toEqual([]);
    },
  );

  it('favicon.ico porte ses tailles, aux couleurs des jetons', async () => {
    const entrees = lireIco(readFileSync(join(RACINE, FAVICON.chemin)));
    expect(entrees.map((e: { cote: number }) => e.cote)).toEqual(FAVICON.cotes);
    for (const { cote, png } of entrees) {
      expect(await ecartsDeLImage(png, FAVICON.tuile, cote), `favicon.ico ${cote} px périmé → ${REGENERER}`).toEqual([]);
    }
  });
});

describe('aucune valeur de la palette ne se recopie dans le code', () => {
  const motifs = motifsDeCopie(palette);

  function sources(rep: string): string[] {
    return readdirSync(rep).flatMap((nom) => {
      const chemin = join(rep, nom);
      if (statSync(chemin).isDirectory()) return sources(chemin);
      return /\.(tsx?|css|mjs)$/.test(nom) ? [chemin] : [];
    });
  }

  it('auto-épreuve : une copie dans le code est vue, sous toutes ses formes ; un commentaire ne l’est pas', () => {
    const primaire = palette.clair.primary.toUpperCase();
    const [r, g, b] = canaux(palette.clair.foreground);
    expect(copies(`const c = '${primaire}';`, motifs)).toHaveLength(1);
    expect(copies(`box-shadow: 0 2px 6px rgba(${r}, ${g}, ${b}, 0.18);`, motifs)).toHaveLength(1);
    expect(copies(`color: rgb(${r} ${g} ${b} / 50%);`, motifs)).toHaveLength(1);
    expect(copies(`<p style={{ color: "${palette.sombre.primary}" }}>{/* ${primaire} */}</p>`, motifs)).toHaveLength(1);
    // Ni un commentaire, ni un hex plus long qui commencerait pareil, ni le blanc fonctionnel.
    expect(copies(`// ${primaire}\n/* rgba(${r}, ${g}, ${b}, 0.3) */\nconst u = 'https://x/${primaire.slice(1)}';`, motifs)).toEqual([]);
    expect(copies(`const c = '${palette.clair.primary}0';`, motifs)).toEqual([]);
    expect(copies(`background-color: #ffffff;`, motifs)).toEqual([]);
    // Et le mode qui ne liste que les commentaires (`npm run gen:palette -- --report`).
    expect(copies(`// ${primaire}`, motifs, { dans: 'commentaires' })).toHaveLength(1);
  });

  it('auto-épreuve : dans globals.css, les deux blocs sources sont admis, une copie hors d’eux ne l’est pas', () => {
    const css = lire('src/app/globals.css');
    expect(copies(css, motifs).length, 'les blocs sources portent bien des valeurs').toBeGreaterThan(20);
    expect(copies(texteAJuger('src/app/globals.css', css), motifs)).toEqual([]);
    const fautive = `${css}\n.x { border: 1px solid ${palette.clair.primary}; }\n`;
    expect(copies(texteAJuger('src/app/globals.css', fautive), motifs)).toHaveLength(1);
  });

  it('src/ ne porte aucune valeur de la palette hors des deux blocs de globals.css, du module engendré et des maquettes', () => {
    const fichiers = sources(join(RACINE, 'src')).map((f) => relative(RACINE, f));
    expect(fichiers.length, 'la garde ne lit pas le bon dossier').toBeGreaterThan(1000);
    const fautes = fichiers
      .filter((f) => !SOURCES_ADMISES.includes(f) && !estUneMaquette(f))
      .flatMap((f) => copies(texteAJuger(f, lire(f)), motifs).map((c: { ligne: number; hex: string; extrait: string }) => `${f}:${c.ligne}  ${c.hex}  ${c.extrait}`));
    expect(
      fautes,
      'une valeur de la palette est recopiée : importer PALETTE_CLAIRE / PALETTE_SOMBRE de @/lib/palette-de-la-charte, ' +
        'ou écrire le jeton (bg-primary, var(--primary))',
    ).toEqual([]);
  });
});
