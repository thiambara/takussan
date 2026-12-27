import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DOSSIER = join(__dirname, '..');
/** `w-[…px]`, `min-w-`, `max-w-`, `size-`, préfixes de variante compris ; ni `h-[…px]`, ni `min-h-`. */
const LARGEUR_EN_PIXELS = /(?<![\w-])(?:(?:min-|max-)?w|size)-\[\d*\.?\d+px\]/g;

/** TCK-3936 (P338.06, ADR-0107 § 4) — une largeur en pixels ne suit pas la police : « Approuver » touchait le bord. */
describe('Accueil de la console — aucune largeur en px', () => {
  it('le motif voit les largeurs, et elles seules', () => {
    expect('md:w-[104px] size-[30px] max-w-[1280px]'.match(LARGEUR_EN_PIXELS)).toEqual(['w-[104px]', 'size-[30px]', 'max-w-[1280px]']);
    expect('h-[48px] min-h-[44px] w-[6.5rem]'.match(LARGEUR_EN_PIXELS)).toBeNull();
  });

  it('dans aucun fichier du dossier', () => {
    const fichiers = readdirSync(DOSSIER).filter((nom) => nom.endsWith('.tsx'));
    expect(fichiers.length).toBeGreaterThan(3);
    expect(fichiers.flatMap((nom) => (readFileSync(join(DOSSIER, nom), 'utf8').match(LARGEUR_EN_PIXELS) ?? []).map((m) => `${nom} ${m}`))).toEqual([]);
  });
});
