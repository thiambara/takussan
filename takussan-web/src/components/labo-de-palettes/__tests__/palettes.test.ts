import { describe, expect, it } from 'vitest';

import { PALETTE_CLAIRE, PALETTE_SOMBRE } from '@/lib/palette-de-la-charte';

import { contraste, normaliserHex } from '../couleur';
import {
  controlesDeLisibilite,
  deriverJetons,
  deriverJetonsSombres,
  feuilleDeLaPalette,
  genererDepuisUneCouleur,
  GRAINES_LIN,
  lireUnePaletteCollee,
  PALETTES,
  paletteParId,
} from '../palettes';

/** Les jetons que la palette de marque NE touche pas : sémantiques (contrastes gardés) et fonctionnels. */
const HORS_MARQUE = new Set([
  'destructive', 'warning', 'warning-foreground', 'success', 'success-foreground', 'info', 'info-foreground',
  'scrim', 'chart-3',
]);

describe('les palettes du labo (TCK-3094)', () => {
  it('propose la charte et cinq marques, dont Apple et Airbnb', () => {
    expect(PALETTES.map((p) => p.id)).toEqual(['lin', 'apple', 'airbnb', 'stripe', 'linear', 'revolut']);
    expect(paletteParId('airbnb')?.graines.primaire).toBe('#ff385c');
    expect(paletteParId('apple')?.graines.primaire).toBe('#0066cc');
  });

  it('la charte est lue dans le module engendré, jamais recopiée (ADR-0145)', () => {
    expect(GRAINES_LIN.primaire).toBe(PALETTE_CLAIRE.primary);
    expect(GRAINES_LIN.fond).toBe(PALETTE_CLAIRE.background);
  });

  it('la dérivation couvre TOUS les jetons de marque de la charte, sinon une partie du site resterait en Lin', () => {
    const marque = Object.keys(PALETTE_CLAIRE).filter((j) => !HORS_MARQUE.has(j)).sort();
    for (const p of PALETTES) {
      expect(Object.keys(deriverJetons(p.graines)).sort(), p.id).toEqual(marque);
    }
  });

  it('chaque valeur dérivée est un hexadécimal valide', () => {
    for (const p of PALETTES) {
      for (const [jeton, valeur] of Object.entries({ ...deriverJetons(p.graines), ...deriverJetonsSombres(p.graines) })) {
        expect(normaliserHex(valeur), `${p.id} --${jeton}`).toBe(valeur);
      }
    }
  });

  it('le texte courant et le texte secondaire tiennent AA sur le fond, pour chaque palette', () => {
    for (const p of PALETTES) {
      const [texte, secondaire] = controlesDeLisibilite(p.graines);
      expect(texte!.ratio, `${p.id} texte`).toBeGreaterThanOrEqual(4.5);
      expect(secondaire!.ratio, `${p.id} texte secondaire`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('les portées sombres reçoivent un primaire lisible sur la carte sombre de la charte', () => {
    for (const p of PALETTES) {
      expect(contraste(deriverJetonsSombres(p.graines).primary!, PALETTE_SOMBRE.card), p.id).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('la feuille l’emporte sur :root (html:root) et redit les portées .dark', () => {
    const feuille = feuilleDeLaPalette(paletteParId('airbnb')!.graines);
    expect(feuille).toMatch(/^html:root \{\n {2}--background: #ffffff;/);
    expect(feuille).toContain('--primary: #ff385c;');
    expect(feuille).toContain('html:root .dark {');
  });

  it('une couleur seule engendre une palette entière qui garde ce primaire', () => {
    const g = genererDepuisUneCouleur('#2D6A4F');
    expect(g.primaire).toBe('#2d6a4f');
    expect(contraste(g.encre, g.fond)).toBeGreaterThanOrEqual(7);
  });
});

describe('lireUnePaletteCollee', () => {
  it('lit le JSON exporté', () => {
    const lue = lireUnePaletteCollee('{ "primaire": "#635BFF", "fond": "fff" }', GRAINES_LIN);
    expect(lue?.primaire).toBe('#635bff');
    expect(lue?.fond).toBe('#ffffff');
    expect(lue?.encre).toBe(GRAINES_LIN.encre);
  });

  it('lit des codes dans l’ordre fond, surface, encre, primaire, accent, bordure', () => {
    const lue = lireUnePaletteCollee('#f5f5f7 #ffffff #1d1d1f #0066cc', GRAINES_LIN);
    expect(lue).toMatchObject({ fond: '#f5f5f7', surface: '#ffffff', encre: '#1d1d1f', primaire: '#0066cc' });
    expect(lue?.accent).toBe(GRAINES_LIN.accent);
    expect(lue?.surPrimaire).toBeUndefined();
  });

  it('un seul code engendre la palette', () => {
    expect(lireUnePaletteCollee('ff385c', GRAINES_LIN)?.primaire).toBe('#ff385c');
  });

  it('rend null sur un texte sans couleur ou un JSON abîmé', () => {
    expect(lireUnePaletteCollee('bonjour', GRAINES_LIN)).toBeNull();
    expect(lireUnePaletteCollee('{ "primaire": ', GRAINES_LIN)).toBeNull();
    expect(lireUnePaletteCollee('', GRAINES_LIN)).toBeNull();
  });
});
