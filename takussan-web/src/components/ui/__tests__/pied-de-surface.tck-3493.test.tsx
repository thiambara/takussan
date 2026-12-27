/**
 * TCK-3493 (P287.02) — le pied d'une feuille ou d'un panneau ouvert relève le toast : la hauteur publiée suit le pied
 * monté, `--toast-bas` l'ajoute, et une surface sans pied ne change rien.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';

import { FeuilleDuBas } from '../feuille-du-bas';
import { PanneauDroit } from '../panneau-droit';

const publiee = () => document.documentElement.style.getPropertyValue('--pied-de-surface-hauteur');

let hauteurs: Record<string, number> = {};
let mesures: { cible: Element; mesurer: () => void; options?: ResizeObserverOptions }[] = [];
let largeur = 390;

/** `(width >= Nrem)`, seul ou avec d'autres conditions, contre `largeur`. */
const correspond = (requete: string) =>
  [...requete.matchAll(/width >= ([\d.]+)rem/g)].every((m) => largeur >= Number(m[1]) * 16);

beforeEach(() => {
  hauteurs = { 'feuille-du-bas-pied': 68, 'panneau-droit-pied': 61 };
  mesures = [];
  largeur = 390;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return { height: hauteurs[this.dataset.slot ?? ''] ?? 0 } as DOMRect;
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly mesurer: () => void) {}
      observe(cible: Element, options?: ResizeObserverOptions) {
        mesures.push({ cible, mesurer: this.mesurer, options });
      }
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('matchMedia', (requete: string) => ({
    matches: correspond(requete),
    media: requete,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const feuille = (open: boolean, props: Partial<Parameters<typeof FeuilleDuBas>[0]> = {}) =>
  withIntl(
    <FeuilleDuBas open={open} titre="Feuille" pied={<button>Envoyer</button>} {...props}>
      corps
    </FeuilleDuBas>,
  );

describe('PiedDeSurface — la hauteur publiée (P287.02)', () => {
  it('feuille ouverte : la hauteur mesurée de son pied, suivie quand il grandit, retirée à la fermeture', () => {
    const { rerender } = render(feuille(false));
    expect(publiee()).toBe('');

    rerender(feuille(true));
    expect(publiee()).toBe('68px');

    const pied = document.querySelector('[data-slot="feuille-du-bas-pied"]');
    const mesure = mesures.find((m) => m.cible === pied)!;
    expect(mesure.options).toEqual({ box: 'border-box' });
    hauteurs['feuille-du-bas-pied'] = 120;
    act(() => mesure.mesurer());
    expect(publiee()).toBe('120px');

    rerender(feuille(false));
    expect(publiee()).toBe('');
  });

  it('panneau de droite : de même', () => {
    largeur = 1440;
    const { unmount } = render(
      withIntl(
        <PanneauDroit open titre="Panneau" pied={<button>Enregistrer</button>}>
          corps
        </PanneauDroit>,
      ),
    );
    expect(publiee()).toBe('61px');
    unmount();
    expect(publiee()).toBe('');
  });

  it('une surface sans pied ne publie rien', () => {
    render(feuille(true, { pied: undefined }));
    expect(publiee()).toBe('');
  });

  it.each([
    [390, '68px'],
    [1440, ''],
  ])('dialogue centré dès md, à %i px : %j', (px, attendue) => {
    largeur = px;
    render(feuille(true, { bureau: 'dialogue' }));
    expect(publiee()).toBe(attendue);
  });

  it('deux surfaces : le pied du dessus compte, et sa fermeture rend la place à l’autre', () => {
    const premier = render(feuille(true));
    const second = render(
      withIntl(
        <PanneauDroit open titre="Panneau" pied={<button>Enregistrer</button>}>
          corps
        </PanneauDroit>,
      ),
    );
    expect(publiee()).toBe('61px');
    second.unmount();
    expect(publiee()).toBe('68px');
    premier.unmount();
    expect(publiee()).toBe('');
  });
});

describe('`--toast-bas` ajoute le pied', () => {
  it('chaque formule l’ajoute une fois, et il vaut 0 sans surface', () => {
    const css = readFileSync(join(__dirname, '../../../app/globals.css'), 'utf8');
    const formules = [...css.matchAll(/--toast-bas: (calc\([^;]+\));/g)].map((m) => m[1]!);
    expect(formules).toHaveLength(6);
    for (const f of formules) expect(f.split('+ var(--pied-de-surface-hauteur, 0px)'), f).toHaveLength(2);
  });
});

describe('les surfaces à pied fixe passent par `PiedDeSurface`', () => {
  it.each([
    'admin/super/briques/RecapitulatifDuGeste.tsx',
    'admin/super/radar/RadarIntakeSheet.tsx',
    'admin/super/radar/cibles/PanneauCible.tsx',
    'customer/CustomerMinimalProfileSheet.tsx',
    'lien-public/FeuilleDeLien.tsx',
    'messages/ConversationInfoSheet.tsx',
    'property-dashboard/PropertyListFilters.tsx',
    'ui/feuille-du-bas.tsx',
    'ui/panneau-droit.tsx',
  ])('%s', (fichier) => {
    expect(readFileSync(join(__dirname, '../..', fichier), 'utf8')).toMatch(/<PiedDeSurface\b/);
  });
});
