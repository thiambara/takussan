// La palette de la charte : sa lecture dans `src/app/globals.css` et ses rendus purs (ADR-0145, TCK-3092).
//
// La source est faite des DEUX blocs de jetons de `globals.css` : le premier `:root {` (clair) et le premier
// `.dark {` (la surface sombre locale, TCK-452). Le repérage du bloc est celui de `scripts/lib/contraste.mjs`
// (`indexOf('<sélecteur> {')` jusqu'au premier `\n}`), que lisent les gardes racine : une seule notion de « bloc »
// pour toutes les lectures.
//
// Ce module n'a aucune dépendance et n'écrit rien. Il est importé par :
//   · `scripts/gen-palette.mjs`, qui écrit ce que ces rendus produisent ;
//   · `src/lib/__tests__/palette-de-la-charte.test.ts`, qui vérifie que c'est à jour ;
//   · `scripts/check-palette-documentee.mjs` (à la racine), qui fait de même pour `docs/design-guidelines.md`.

/** @typedef {Record<string, string>} Jetons */
/** @typedef {{ clair: Jetons, sombre: Jetons }} Palette */

/** Les deux blocs sources, dans l'ordre où le module engendré les expose. */
export const BLOCS = [
  { nom: 'PALETTE_CLAIRE', theme: 'clair', selecteur: ':root' },
  { nom: 'PALETTE_SOMBRE', theme: 'sombre', selecteur: '.dark' },
];

/** La commande qui régénère tout. Chaque message d'échec la nomme. */
export const REGENERER = 'cd takussan-web && npm run gen:palette';

/** Le corps d'un bloc de premier niveau, ou `''` (même repérage que `scripts/lib/contraste.mjs`). */
export function bloc(css, selecteur) {
  const i = css.indexOf(`${selecteur} {`);
  if (i === -1) return '';
  const j = css.indexOf('\n}', i);
  return j === -1 ? '' : css.slice(i, j);
}

const COULEUR = /^(#[0-9a-fA-F]{3,8}|(?:oklch|oklab|rgba?|hsla?)\([^)]*\))$/;

/**
 * Les jetons de COULEUR des deux blocs : `{ clair: { nom: valeur }, sombre: { nom: valeur } }`, dans l'ordre de
 * déclaration. Un hexadécimal est rendu en minuscules ; une autre forme (`oklch(1 0 0 / 10%)`) telle quelle.
 * `--radius`, `--floating-dock-base` et les autres valeurs qui ne sont pas des couleurs n'y entrent pas.
 *
 * Lève si un bloc manque ou ne porte aucune couleur : une palette vide n'est pas une palette.
 *
 * @param {string} css
 * @returns {Palette}
 */
export function lirePalette(css) {
  const palette = /** @type {Palette} */ ({ clair: {}, sombre: {} });
  for (const { theme, selecteur } of BLOCS) {
    const corps = bloc(css, selecteur).replace(/\/\*[\s\S]*?\*\//g, '');
    /** @type {Jetons} */
    const jetons = {};
    for (const [, nom, brut] of corps.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
      const valeur = brut.trim();
      if (!COULEUR.test(valeur)) continue;
      jetons[nom] = valeur.startsWith('#') ? valeur.toLowerCase() : valeur;
    }
    if (Object.keys(jetons).length === 0) {
      throw new Error(`globals.css : le bloc « ${selecteur} { » est introuvable ou ne déclare aucune couleur.`);
    }
    palette[theme] = jetons;
  }
  return palette;
}

const cle = (nom) => (/^[a-z][a-zA-Z0-9]*$/.test(nom) ? nom : `'${nom}'`);

/** Le texte du module engendré `src/lib/palette-de-la-charte.ts`. */
export function rendreModule(palette) {
  const lignes = [
    '/*',
    ' * ENGENDRÉ depuis les deux blocs de jetons de `src/app/globals.css` (ADR-0145, TCK-3092).',
    ' * Ne pas éditer : changer la valeur dans `globals.css`, puis régénérer :',
    ` *   ${REGENERER}`,
    ' *',
    ' * Pour ce qui ne lit pas la feuille de style : le manifeste, le service worker, l’image de partage et les',
    ' * tables de contraste des tests. Un composant écrit `bg-primary`, jamais une valeur.',
    ' */',
    '',
  ];
  for (const { nom, theme, selecteur } of BLOCS) {
    lignes.push(`/** Le bloc \`${selecteur}\` de \`globals.css\`. */`);
    lignes.push(`export const ${nom} = {`);
    for (const [jeton, valeur] of Object.entries(palette[theme])) lignes.push(`  ${cle(jeton)}: '${valeur}',`);
    lignes.push('} as const;', '');
  }
  lignes.push('export type JetonDeCouleur = keyof typeof PALETTE_CLAIRE;', '');
  return lignes.join('\n');
}

// ── Les icônes ─────────────────────────────────────────────────────────────────────────────────────────────────
//
// Le symbole est celui de `SymboleTakussan` (`src/components/brand/Logo.tsx`), au centième près : le test de la
// marque (TCK-583) compare les tracés. Tuile en `--foreground`, rayons en `--primary`, toit et horizon en
// `--background` — la marque sur sa barre d'encre (TCK-621).

/** Le cadre du symbole (le `viewBox` de `SymboleTakussan`). */
export const CADRE_DU_SYMBOLE = { x: 2.6, y: 11.6, largeur: 42.8, hauteur: 30 };

const RAYONS = [
  'M10.00 33.00L4.00 33.00',
  'M11.88 26.00L6.68 23.00',
  'M17.00 20.88L14.00 15.68',
  'M24.00 19.00L24.00 13.00',
  'M31.00 20.88L34.00 15.68',
  'M36.12 26.00L41.32 23.00',
  'M38.00 33.00L44.00 33.00',
];

/**
 * Les tuiles. `arrondie` : celle de `icon.svg` (16 unités, rayon 4, symbole sur 13 × 9), coins transparents — les
 * icônes « any » et le favicon. Les deux autres sont pleines, sans arrondi (le système pose son masque), le symbole
 * sur la largeur des fichiers rendus au TCK-583, mesurée sur leurs pixels : 60 % pour `icon-maskable-512.png` (dans
 * la zone sûre d'une icône masquable), 62 % pour `apple-icon.png`.
 */
export const TUILES = {
  arrondie: { cote: 16, rayon: 4, symbole: { x: 1.5, y: 3.5, largeur: 13, hauteur: 9 } },
  masquable: { cote: 100, rayon: 0, symbole: { x: 20, y: 20, largeur: 60, hauteur: 60 } },
  apple: { cote: 100, rayon: 0, symbole: { x: 19, y: 19, largeur: 62, hauteur: 62 } },
};

const nombre = (n) => String(Math.round(n * 1000) / 1000);

/** Le SVG d'une tuile, aux couleurs du thème clair. `taille` pose `width`/`height` (rendu raster). */
export function rendreIconeSvg(palette, { tuile = 'arrondie', taille } = {}) {
  const { foreground: encre, background: lin, primary: rayons } = palette.clair;
  const t = TUILES[tuile];
  const c = CADRE_DU_SYMBOLE;
  const s = t.symbole;
  const cote = taille ?? t.cote;
  const coin = t.rayon > 0 ? ` rx="${nombre(t.rayon)}"` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t.cote} ${t.cote}" width="${cote}" height="${cote}">` +
    `<rect width="${t.cote}" height="${t.cote}"${coin} fill="${encre}"/>` +
    `<svg x="${nombre(s.x)}" y="${nombre(s.y)}" width="${nombre(s.largeur)}" height="${nombre(s.hauteur)}" ` +
    `viewBox="${c.x} ${c.y} ${c.largeur} ${c.hauteur}" fill="none">` +
    `<g stroke="${rayons}" stroke-width="2.6" stroke-linecap="round">${RAYONS.map((d) => `<path d="${d}"/>`).join('')}</g>` +
    `<path d="M13 33 24 23l11 10" stroke="${lin}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="M5 39.5H43" stroke="${lin}" stroke-width="3" stroke-linecap="round"/>` +
    '</svg></svg>\n'
  );
}

/**
 * Les fichiers raster engendrés : chemin depuis `takussan-web/`, tuile, côté en pixels, canal alpha. Les tailles
 * de `favicon.ico` sont celles du fichier rendu au TCK-583.
 */
export const RASTERS = [
  { chemin: 'public/icons/icon-192.png', tuile: 'arrondie', cote: 192, alpha: true },
  { chemin: 'public/icons/icon-512.png', tuile: 'arrondie', cote: 512, alpha: true },
  { chemin: 'public/icons/icon-maskable-512.png', tuile: 'masquable', cote: 512, alpha: true },
  { chemin: 'src/app/apple-icon.png', tuile: 'apple', cote: 180, alpha: false },
];
export const FAVICON = { chemin: 'src/app/favicon.ico', tuile: 'arrondie', cotes: [16, 32, 48] };

/** Un point du cadre du symbole, en pixels d'une tuile de `cote` px (placement `xMidYMid meet`). */
function versPixel(tuile, cote, vx, vy) {
  const t = TUILES[tuile];
  const k = cote / t.cote;
  const s = t.symbole;
  const c = CADRE_DU_SYMBOLE;
  const echelle = Math.min(s.largeur / c.largeur, s.hauteur / c.hauteur);
  const ox = s.x + (s.largeur - c.largeur * echelle) / 2;
  const oy = s.y + (s.hauteur - c.hauteur * echelle) / 2;
  return { x: Math.floor((ox + (vx - c.x) * echelle) * k), y: Math.floor((oy + (vy - c.y) * echelle) * k) };
}

/**
 * Les pixels qu'une icône doit porter, et le jeton qu'ils doivent valoir : la tuile (bas, au centre), l'horizon,
 * le rayon vertical, et le coin (transparent pour une tuile arrondie). Sous 48 px, les traits ne couvrent plus un
 * pixel plein : seuls la tuile et le coin sont exigés.
 */
export function echantillons(tuile, cote) {
  const points = [
    { quoi: 'la tuile', jeton: 'foreground', ...{ x: Math.floor(cote / 2), y: Math.floor(cote * 0.9) } },
    { quoi: 'le coin', jeton: TUILES[tuile].rayon > 0 ? null : 'foreground', x: 0, y: 0 },
  ];
  if (cote >= 48) {
    points.push({ quoi: "l'horizon", jeton: 'background', ...versPixel(tuile, cote, 24, 39.5) });
    points.push({ quoi: 'le rayon vertical', jeton: 'primary', ...versPixel(tuile, cote, 24, 15.5) });
  }
  return points;
}

/** `#rrggbb` → `[r, g, b]`. */
export function canaux(hex) {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
}

/** Les entrées d'un conteneur ICO : `[{ cote, png: Buffer }]`. */
export function lireIco(octets) {
  if (octets.readUInt16LE(0) !== 0 || octets.readUInt16LE(2) !== 1) throw new Error("ce n'est pas un fichier ICO");
  const n = octets.readUInt16LE(4);
  return Array.from({ length: n }, (_, i) => {
    const e = 6 + 16 * i;
    const taille = octets.readUInt32LE(e + 8);
    const debut = octets.readUInt32LE(e + 12);
    return { cote: octets[e] || 256, png: octets.subarray(debut, debut + taille) };
  });
}

/** Un conteneur ICO à partir de PNG carrés : `[{ cote, png: Buffer }]`. */
export function ecrireIco(entrees) {
  const tete = Buffer.alloc(6 + 16 * entrees.length);
  tete.writeUInt16LE(0, 0);
  tete.writeUInt16LE(1, 2);
  tete.writeUInt16LE(entrees.length, 4);
  let decalage = tete.length;
  entrees.forEach(({ cote, png }, i) => {
    const e = 6 + 16 * i;
    tete[e] = cote >= 256 ? 0 : cote;
    tete[e + 1] = cote >= 256 ? 0 : cote;
    tete.writeUInt16LE(1, e + 4);
    tete.writeUInt16LE(32, e + 6);
    tete.writeUInt32LE(png.length, e + 8);
    tete.writeUInt32LE(decalage, e + 12);
    decalage += png.length;
  });
  return Buffer.concat([tete, ...entrees.map((e) => e.png)]);
}

// ── Les copies ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Le fichier source : ses deux blocs de jetons portent les valeurs ; le reste de la feuille lit les jetons. */
export const SOURCE = 'src/app/globals.css';

/** Le module engendré : le seul autre fichier où une valeur de la palette a le droit d'être écrite. */
export const SOURCES_ADMISES = ['src/lib/palette-de-la-charte.ts'];

/**
 * La feuille SANS ses deux blocs sources (remplacés par des blancs, sauts de ligne gardés) : une valeur de la
 * palette écrite ailleurs dans `globals.css` — une ombre en `rgba(…)`, une bordure — est une copie comme une autre.
 */
export function horsDesBlocsSources(css) {
  let resultat = css;
  for (const { selecteur } of BLOCS) {
    const corps = bloc(resultat, selecteur);
    if (corps) resultat = resultat.replace(corps, corps.replace(/[^\n]/g, ' '));
  }
  return resultat;
}

/** Le texte d'une source tel que la garde doit le lire. */
export const texteAJuger = (chemin, texte) => (chemin === SOURCE ? horsDesBlocsSources(texte) : texte);

/** Les maquettes du playground figent une référence de fidélité (ADR-0106) : hors de la règle. */
export const estUneMaquette = (chemin) => chemin.includes('/playground/');

/**
 * Les motifs d'une copie : chaque hexadécimal de la palette (6 chiffres, toute casse) et son triplet décimal
 * (`rgb(31, 24, 18`, `rgba(31,24,18`, `rgb(31 24 18`). Le blanc et le noir en sont exclus : ce sont des couleurs
 * fonctionnelles (le fond d'un QR code, le voile), pas des choix de charte.
 */
export function motifsDeCopie(palette) {
  const valeurs = new Set(
    [...Object.values(palette.clair), ...Object.values(palette.sombre)].filter((v) => /^#[0-9a-f]{6}$/.test(v)),
  );
  valeurs.delete('#ffffff');
  valeurs.delete('#000000');
  return [...valeurs].sort().map((hex) => {
    const [r, g, b] = canaux(hex);
    return {
      hex,
      motif: new RegExp(`${hex}(?![0-9a-f])|rgba?\\(\\s*${r}\\s*[,\\s]\\s*${g}\\s*[,\\s]\\s*${b}\\b`, 'gi'),
    };
  });
}

/**
 * Le code d'une source, commentaires effacés (blocs, JSX compris, et fins de ligne), sauts de ligne gardés pour
 * que les numéros de ligne restent justes. Une URL (`https://`) n'est pas un commentaire. Même règle que
 * `scripts/champs.mjs` : un `//` dans une chaîne peut effacer la fin d'une ligne — la garde peut alors manquer une
 * copie, jamais en inventer une.
 */
export function sansCommentaires(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (b) => b.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"\\])\/\/[^\n]*/g, (_, avant) => avant);
}

/** Les copies d'une source : `[{ ligne, hex, extrait }]`. `dans: 'commentaires'` ne rend que celles des commentaires. */
export function copies(source, motifs, { dans = 'code' } = {}) {
  const code = sansCommentaires(source);
  const lignesCode = code.split('\n');
  const lignesSource = source.split('\n');
  const trouvees = [];
  lignesSource.forEach((ligneSource, i) => {
    for (const { hex, motif } of motifs) {
      motif.lastIndex = 0;
      const dansLeCode = motif.test(lignesCode[i] ?? '');
      motif.lastIndex = 0;
      const dansLaLigne = motif.test(ligneSource);
      motif.lastIndex = 0;
      if (dans === 'code' ? dansLeCode : dansLaLigne && !dansLeCode) {
        trouvees.push({ ligne: i + 1, hex, extrait: ligneSource.trim().slice(0, 140) });
      }
    }
  });
  return trouvees;
}
