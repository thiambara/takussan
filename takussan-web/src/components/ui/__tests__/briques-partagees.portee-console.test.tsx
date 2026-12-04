import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Inbox } from 'lucide-react';

import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/feedback/EmptyState';
import { withIntl } from '@/test/intl';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Lot fidélité 5 (ADR-0142) — trois briques partagées avec `/app` prennent les valeurs des maquettes de la console
 * SANS changer `/app` ni le site public : par un jeton dont la valeur hors de la console est la classe d'avant
 * (`globals.css`, bloc `portee-de-la-console`, gardé par `src/app/__tests__/portee-de-la-console.test.ts`), ou par
 * une variante `portee-console:` sur un élément interne. jsdom n'évalue pas `:has()` : ce test garde les CLASSES
 * posées ; les valeurs rendues se mesurent au navigateur (`scripts/fidelite`, relevés avant/après).
 */
describe('ui/Dialog — sa place passe par les jetons', () => {
  it('haut, décalage et hauteur maximale lus sur les jetons ; plus de `top-1/2 -translate-y-1/2` en dur', async () => {
    render(
      withIntl(
        <Dialog open>
          <DialogContent className="sm:max-w-lg">
            <DialogTitle>Titre</DialogTitle>
          </DialogContent>
        </Dialog>,
      ),
    );
    await screen.findByText('Titre');
    const classes = document.querySelector('[data-slot="dialog-content"]')!.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(['top-haut-dialogue', 'translate-y-decalage-dialogue', 'max-h-hauteur-max-dialogue']));
    expect(classes).not.toContain('top-1/2');
    expect(classes).not.toContain('-translate-y-1/2');
  });

  it('un appelant qui pose sa place la garde (`maintenance` : `top-[4rem] translate-y-0`)', async () => {
    render(
      withIntl(
        <Dialog open>
          <DialogContent className="top-[4rem] translate-y-0">
            <DialogTitle>Assistant</DialogTitle>
          </DialogContent>
        </Dialog>,
      ),
    );
    await screen.findByText('Assistant');
    const classes = document.querySelector('[data-slot="dialog-content"]')!.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(['top-[4rem]', 'translate-y-0']));
    expect(classes).not.toContain('top-haut-dialogue');
    expect(classes).not.toContain('translate-y-decalage-dialogue');
  });
});

describe('Button — une seule épaisseur de bord par variante', () => {
  const epaisseurs = (classes: string) => classes.split(/\s+/).filter((c) => c === 'border' || /^border-(\d|\(length:)/.test(c));

  it.each(['default', 'secondary', 'ghost', 'link', 'sombre'] as const)('`%s` lit `--epaisseur-bord-bouton` (0 sous la console)', (variant) => {
    expect(epaisseurs(buttonVariants({ variant }))).toEqual(['border-(length:--epaisseur-bord-bouton)']);
  });

  it.each(['outline', 'destructive'] as const)('`%s` garde son bord de 1 px, que la maquette dessine', (variant) => {
    expect(epaisseurs(buttonVariants({ variant }))).toEqual(['border']);
  });

  it('la base ne porte plus d’épaisseur, seulement la couleur transparente', () => {
    render(<Button>Enregistrer</Button>);
    const b = screen.getByRole('button', { name: 'Enregistrer' });
    expect(b.className.split(/\s+/)).toContain('border-transparent');
    expect(epaisseurs(b.className)).toEqual(['border-(length:--epaisseur-bord-bouton)']);
  });
});

describe('EmptyState — les pièces du `Vide` des maquettes, sous la console seulement', () => {
  it.each(['carte', 'nue'] as const)('variante `%s` : disque, titre, phrase et icône portent leurs variantes `portee-console:`', (variant) => {
    render(<EmptyState variant={variant} icon={<Inbox className="size-8" aria-hidden="true" />} title="Rien" description="Une phrase." action={<button type="button">Agir</button>} />);
    const titre = screen.getByRole('heading', { name: 'Rien' });
    expect(titre.className).toContain('portee-console:text-action');
    expect(titre.className).toContain('portee-console:font-sans');
    const disque = titre.previousElementSibling as HTMLElement;
    expect(disque.className).toContain('portee-console:size-12');
    expect(disque.className).toContain('portee-console:text-muted-foreground');
    expect(disque.className).toContain('portee-console:[&_svg]:size-6');
    expect(screen.getByText('Une phrase.').className).toContain('portee-console:text-ui');
    // Hors de la console, les classes d'avant restent posées : `/app` et le site public ne changent pas.
    expect(titre.className).toContain('text-base');
    expect(screen.getByText('Une phrase.').className).toContain('text-sm');
  });

  it('la carte prend le filet plein et `px-6 py-14` du `Vide` sous la console ; son action, 20 px', () => {
    render(<EmptyState icon={<Inbox aria-hidden="true" />} title="Rien" action={<button type="button">Agir</button>} />);
    const carte = screen.getByRole('heading', { name: 'Rien' }).parentElement!;
    expect(carte.className).toContain('border-dashed');
    expect(carte.className).toContain('portee-console:border-solid');
    expect(carte.className).toContain('portee-console:py-14');
    expect(screen.getByRole('button', { name: 'Agir' }).parentElement!.className).toContain('portee-console:mt-5');
  });
});

describe('dialogues à hauteur en dur — bornés par le jeton sous la console (lot fidélité 5)', () => {
  // Au bureau de la console le dialogue part de 64 px : `90dvh` seul déborde sous une fenêtre de 640 px.
  const source = (chemin: string) => readFileSync(resolve(__dirname, '../../..', chemin), 'utf8');
  const BORNE = 'max-h-[min(90dvh,var(--spacing-hauteur-max-dialogue))]';

  it('GardeDoubleFacteur, servie aussi par /app, garde 90dvh hors de la console', () => {
    const s = source('components/auth/GardeDoubleFacteur.tsx');
    expect(s).toContain(`max-h-[90dvh] overflow-y-auto sm:max-w-md portee-console:${BORNE}`);
  });

  it('CreatePrivacyRequestForm, propre à la console, prend la borne directement', () => {
    const s = source('components/admin/super/CreatePrivacyRequestForm.tsx');
    expect(s).toContain(`<DialogContent className="${BORNE}`);
    expect(s).not.toContain('max-h-[90dvh]');
  });
});
