// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { ignoresParGit, motifsIgnoresParGit } from '../ignores-git.mjs';

/**
 * TCK-3093 — ce qu'ignore git ne compte pour aucune garde. Le lecteur est éprouvé sur un dépôt TEMPORAIRE, pour que
 * le verdict ne dépende ni des maquettes du porteur ni de l'arbre de la CI.
 */
function depotDEssai(): string {
  const racine = mkdtempSync(join(tmpdir(), 'ignores-git-'));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: racine, stdio: 'ignore' });
  git('init', '-q');
  mkdirSync(join(racine, 'src', 'maquettes', 'pages'), { recursive: true });
  mkdirSync(join(racine, 'src', 'composants'), { recursive: true });
  mkdirSync(join(racine, '.git', 'info'), { recursive: true });
  writeFileSync(join(racine, '.gitignore'), 'artefacts/\n*.local.ts\n');
  writeFileSync(join(racine, '.git', 'info', 'exclude'), '/src/maquettes/\n/src/app/*/*/brouillons/\n');
  writeFileSync(join(racine, 'src', 'composants', 'Suivi.tsx'), 'export {};\n');
  writeFileSync(join(racine, 'src', 'composants', 'Suivi.local.ts'), 'export {};\n');
  git('add', 'src/composants/Suivi.tsx', '.gitignore');
  git('add', '-f', 'src/composants/Suivi.local.ts');
  git('-c', 'user.email=essai@exemple.invalid', '-c', 'user.name=essai', 'commit', '-q', '-m', 'essai');
  writeFileSync(join(racine, 'src', 'maquettes', 'pages', 'Maquette.tsx'), 'export {};\n');
  writeFileSync(join(racine, 'src', 'composants', 'EnCours.tsx'), 'export {};\n');
  writeFileSync(join(racine, 'src', 'composants', 'Brouillon.local.ts'), 'export {};\n');
  mkdirSync(join(racine, 'src', 'app', '[locale]', '(public)', 'brouillons'), { recursive: true });
  writeFileSync(join(racine, 'src', 'app', '[locale]', '(public)', 'brouillons', 'page.tsx'), 'export {};\n');
  mkdirSync(join(racine, 'artefacts'));
  writeFileSync(join(racine, 'artefacts', 'outil.cjs'), 'module.exports = {};\n');
  return racine;
}

describe('ignoresParGit — ce qu’ignore git n’est pas du dépôt (TCK-3093)', () => {
  const racine = depotDEssai();
  const ignore = ignoresParGit(join(racine, 'src'));
  const chemin = (...segments: string[]) => join(racine, ...segments);

  it('exclut ce qu’exclut `info/exclude` — le dossier, et chaque fichier qu’il porte', () => {
    expect(ignore(chemin('src', 'maquettes'))).toBe(true);
    expect(ignore(chemin('src', 'maquettes', 'pages', 'Maquette.tsx'))).toBe(true);
  });

  it('exclut ce qu’exclut `.gitignore`, motif de fichier comme dossier', () => {
    expect(ignore(chemin('src', 'composants', 'Brouillon.local.ts'))).toBe(true);
    expect(ignore(chemin('artefacts', 'outil.cjs'))).toBe(true);
  });

  it('garde un fichier SUIVI, même s’il correspond à un motif d’ignorance', () => {
    expect(ignore(chemin('src', 'composants', 'Suivi.tsx'))).toBe(false);
    expect(ignore(chemin('src', 'composants', 'Suivi.local.ts'))).toBe(false);
  });

  it('garde un fichier NON SUIVI mais non ignoré : le travail en cours reste jugé', () => {
    expect(ignore(chemin('src', 'composants', 'EnCours.tsx'))).toBe(false);
  });

  it('ne confond pas un préfixe de nom avec un dossier (`maquettes-bis` n’est pas sous `maquettes/`)', () => {
    expect(ignore(chemin('src', 'maquettes-bis', 'Page.tsx'))).toBe(false);
  });

  it('hors d’un dépôt git, n’exclut rien : l’erreur va du côté strict', () => {
    const horsDepot = mkdtempSync(join(tmpdir(), 'hors-depot-'));
    expect(ignoresParGit(horsDepot)(join(horsDepot, 'x.tsx'))).toBe(false);
  });

  it('rend les mêmes entrées en motifs relatifs à la base, métacaractères de l’App Router échappés', () => {
    expect(motifsIgnoresParGit(join(racine, 'src'))).toEqual([
      'app/\\[locale\\]/\\(public\\)/brouillons/**',
      'composants/Brouillon.local.ts',
      'maquettes/**',
    ]);
    // `artefacts/` vit hors de la base : il n'en sort aucun motif.
    expect(motifsIgnoresParGit(join(racine, 'src')).some((m) => m.startsWith('artefacts'))).toBe(false);
  });
});
