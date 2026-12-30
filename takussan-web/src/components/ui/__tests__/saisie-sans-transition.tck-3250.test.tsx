/**
 * TCK-3250 (P270.01, ADR-0133 § 6, 7 et 11) — le champ focalisé est ramené en vue UNE fois par changement de la fenêtre
 * visible. Une surface qui anime alors sa hauteur ou sa place le ramène dans l'ancienne géométrie, puis se referme sur
 * lui : `duration-*` seul suffit, la propriété de transition calculée valant `all`.
 *
 * jsdom n'a ni transition ni géométrie : ce fichier garde le réglage qui les commande.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { PanneauDroit } from '@/components/ui/panneau-droit';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { estIgnoreParGit } from '@/test/ignores-git.mjs';
import { rendre } from '@/test/rendu';

const champ = <input aria-label="Montant" placeholder="Ex. : 150 000" />;
const SURFACES: readonly (readonly [string, ReactElement])[] = [
  ['DialogContent', <Dialog key="d" open><DialogContent className="duration-300"><DialogTitle>Titre</DialogTitle>{champ}</DialogContent></Dialog>],
  ['SheetContent', <Sheet key="s" open><SheetContent side="bottom"><SheetTitle>Titre</SheetTitle>{champ}</SheetContent></Sheet>],
  ['FeuilleDuBas', <FeuilleDuBas key="f" open titre="Titre">{champ}</FeuilleDuBas>],
  ['PanneauDroit', <PanneauDroit key="p" open titre="Titre">{champ}</PanneauDroit>],
];

describe('TCK-3250 — en saisie, une surface n’anime ni sa hauteur ni sa place', () => {
  it.each(SURFACES)('%s', async (_nom, ui) => {
    rendre(ui);
    const surface = await screen.findByRole('dialog');
    // `duration-*` reste : l'animation d'ouverture le lit, et elle n'est pas une transition.
    expect(surface.className).toMatch(/(^|\s)duration-\d+/);
    expect(surface).toHaveClass('saisie:transition-none');
  });

  it('toute surface qui se dessine elle-même et monte `SuiviDeLaFenetre` porte le même réglage', () => {
    const src = join(process.cwd(), 'src');
    const fautives = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.tsx') && !f.includes('__tests__'))
      .map((f) => join(src, f))
      .filter((f) => !estIgnoreParGit(f))
      .filter((f) => {
        const source = readFileSync(f, 'utf8');
        if (!source.includes('<SuiviDeLaFenetre')) return false;
        const seDessine = /<DialogPrimitive\.Popup\b|role="dialog"/.test(source);
        return seDessine && !source.includes('saisie:transition-none');
      })
      .map((f) => relative(src, f));
    expect(fautives).toEqual([]);
  });
});
