import { describe, expect, it } from 'vitest';
import { reponseDuServeur } from '../largeur-presumee';
import { largeurSelonLAgent } from '../largeur-selon-l-agent';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36';
const TABLETTE = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36';
const BUREAU = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36';

describe('la largeur que le serveur suppose (TCK-4105)', () => {
  it('distingue le téléphone de l’ordinateur, et ne suppose rien d’une tablette ou d’un agent absent', () => {
    for (const agent of [IPHONE, ANDROID]) expect(reponseDuServeur('(width < 48rem)', largeurSelonLAgent(agent))).toBe(true);
    expect(reponseDuServeur('(width >= 80rem)', largeurSelonLAgent(BUREAU))).toBe(true);
    expect(largeurSelonLAgent(TABLETTE)).toBeNull();
    expect(largeurSelonLAgent(null)).toBeNull();
  });

  it('lit les trois écritures de la largeur', () => {
    expect(reponseDuServeur('(width < 48rem)', 90)).toBe(false);
    expect(reponseDuServeur('(min-width: 64rem)', 90)).toBe(true);
    expect(reponseDuServeur('(min-width:64rem)', 24)).toBe(false);
  });

  it('rend `false` sans supposition, et sur ce qu’il ne sait pas juger', () => {
    expect(reponseDuServeur('(width >= 48rem)', null)).toBe(false);
    for (const requete of ['(height > 30rem)', '(width >= 48rem) and (not (pointer: coarse))']) {
      expect(reponseDuServeur(requete, 90)).toBe(false);
    }
  });
});
