#!/usr/bin/env node
/**
 * Garde « LA DOC NE RECOPIE PAS LA PALETTE, ELLE EN EST ENGENDRÉE » (ADR-0145 § 4, TCK-3092).
 *
 * Le défaut qu'elle ferme : les tableaux de `docs/design-guidelines.md` recopiaient les valeurs de `globals.css` à
 * la main. Relevé du 2026-12-16 : le tableau des couleurs sémantiques donnait `--destructive` en
 * `oklch(0.577 0.245 27.325)`, alors que la source porte `#b70110` depuis TCK-480. Personne ne s'en était aperçu :
 * une valeur de doc fausse ne fait rien rougir.
 *
 * Ce qu'elle vérifie : les deux blocs entre marqueurs de `design-guidelines.md` — `palette-valeurs` (chaque jeton de
 * couleur, clair et surface `.dark`) et `palette-series` (les cinq `--chart-*` et leurs rapports de contraste sur
 * `--card` et `--background`, calculés) — sont exactement ce que rend la palette courante de `globals.css`.
 *
 * Pourquoi une garde de Repo CI et pas un test du front : la doc est hors du périmètre attesté de Web CI
 * (`scripts/ci-attestation.mjs`) ; un test vitest qui la lirait serait déclaré vert sur un arbre qu'il n'a pas lu.
 *
 * Usage :
 *   node scripts/check-palette-documentee.mjs            # sort en 1 sur un bloc absent, édité à la main ou périmé
 *   node scripts/check-palette-documentee.mjs --report   # + les blocs attendus
 *   node scripts/check-palette-documentee.mjs --ecrire   # réécrit les blocs (appelé par `npm run gen:palette`)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { contraste } from './lib/contraste.mjs';
import { lirePalette, REGENERER } from '../takussan-web/scripts/palette/palette.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CSS = join(ROOT, 'takussan-web', 'src', 'app', 'globals.css');
const DOC = join(ROOT, 'docs', 'design-guidelines.md');
const REPORT = process.argv.includes('--report');
const ECRIRE = process.argv.includes('--ecrire');

const SEUIL_SERIE = 3;
const fmt = (r) => `${r.toFixed(2).replace('.', ',')}:1`;
const code = (v) => (v === undefined ? '—' : `\`${v}\``);

function valeurs(palette) {
  const noms = [...new Set([...Object.keys(palette.clair), ...Object.keys(palette.sombre)])];
  return [
    '| Jeton | Clair (`:root`) | Surface `.dark` |',
    '|---|---|---|',
    ...noms.map((n) => `| \`--${n}\` | ${code(palette.clair[n])} | ${palette.sombre[n] === undefined ? '— (hérite du clair)' : code(palette.sombre[n])} |`),
  ];
}

function series(palette) {
  const lignes = [
    '| Jeton | Clair | sur `--card` | sur `--background` | Sombre | sur `--card` | sur `--background` |',
    '|---|---|---|---|---|---|---|',
  ];
  let minimum = null;
  for (let i = 1; i <= 5; i += 1) {
    const nom = `chart-${i}`;
    const cellules = [`\`--${nom}\``];
    for (const theme of ['clair', 'sombre']) {
      const t = palette[theme];
      const serie = t[nom] ?? palette.clair[nom];
      cellules.push(code(serie));
      for (const fond of ['card', 'background']) {
        const surface = t[fond] ?? palette.clair[fond];
        const r = contraste(serie, surface);
        if (minimum === null || r < minimum.r) minimum = { r, ou: `\`--${nom}\` sur \`--${fond}\` (${theme})` };
        cellules.push(r < SEUIL_SERIE ? `**${fmt(r)}** ✗` : fmt(r));
      }
    }
    lignes.push(`| ${cellules.join(' | ')} |`);
  }
  lignes.push('', `Minimum : **${fmt(minimum.r)}**, ${minimum.ou} — seuil ${SEUIL_SERIE}:1 (WCAG 2.2 §1.4.11).`);
  return lignes;
}

const BLOCS = [
  { nom: 'palette-valeurs', rendre: valeurs },
  { nom: 'palette-series', rendre: series },
];

const debut = (nom) => `<!-- ${nom}:début — ENGENDRÉ depuis takussan-web/src/app/globals.css, ne pas éditer : ${REGENERER} (ADR-0145) -->`;
const fin = (nom) => `<!-- ${nom}:fin -->`;

function rendre(palette, nom) {
  const b = BLOCS.find((x) => x.nom === nom);
  return [debut(nom), '', ...b.rendre(palette), '', fin(nom)].join('\n');
}

/** Le bloc tel qu'il est dans la doc, marqueurs compris, ou `null`. */
function blocDeLaDoc(doc, nom) {
  const i = doc.indexOf(`<!-- ${nom}:début`);
  const j = doc.indexOf(fin(nom));
  if (i === -1 || j === -1 || j < i) return null;
  return doc.slice(i, j + fin(nom).length);
}

// ── Auto-épreuve : une garde qui ne voit pas changer la palette ne garde rien ───────────────────────────────────
function autoEpreuve(css) {
  const palette = lirePalette(css);
  const mutee = lirePalette(css.replace(/(--chart-3:\s*)#[0-9a-fA-F]{6}/, '$1#000001'));
  for (const { nom } of BLOCS) {
    if (rendre(palette, nom) === rendre(mutee, nom)) {
      throw new Error(`auto-épreuve : le bloc « ${nom} » ne change pas quand --chart-3 change.`);
    }
  }
  if (!rendre(palette, 'palette-valeurs').includes(`\`${palette.clair.primary}\``)) {
    throw new Error('auto-épreuve : le bloc « palette-valeurs » ne porte pas la valeur de --primary.');
  }
}

const css = readFileSync(CSS, 'utf8');
autoEpreuve(css);
const palette = lirePalette(css);
let doc = readFileSync(DOC, 'utf8');
const fautes = [];

for (const { nom } of BLOCS) {
  const attendu = rendre(palette, nom);
  const present = blocDeLaDoc(doc, nom);
  if (present === null) {
    fautes.push(`le bloc « ${nom} » est introuvable (marqueurs \`<!-- ${nom}:début … -->\` / \`${fin(nom)}\`)`);
    continue;
  }
  if (ECRIRE) doc = doc.replace(present, attendu);
  else if (present !== attendu) fautes.push(`le bloc « ${nom} » ne correspond pas à globals.css (édité à la main, ou palette changée sans régénérer)`);
  if (REPORT) console.log(`${attendu}\n`);
}

if (ECRIRE && fautes.length === 0) {
  writeFileSync(DOC, doc);
  console.log('✓ docs/design-guidelines.md');
  process.exit(0);
}
if (fautes.length) {
  console.error('✗ docs/design-guidelines.md :');
  for (const f of fautes) console.error(`  · ${f}`);
  console.error(`\n→ ${REGENERER}`);
  process.exit(1);
}
console.log(`✓ ${BLOCS.length} blocs engendrés de docs/design-guidelines.md conformes à globals.css.`);
