/**
 * L'attente d'un bouton (`enAttente`, P306.01, TCK-3584) : inerte, d'aspect désactivé, mais focalisable. Un bouton en
 * `disabled` perd le focus dans un navigateur, et un menu qui se ferme ne peut pas le lui rendre.
 *
 * ⚠ jsdom, lui, garde le focus sur un bouton `disabled` : ces tests jugent l'attribut, jamais le seul focus.
 */
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { Button } from '../button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../dropdown-menu';

describe('Button — `enAttente`', () => {
  it('reste focalisé, inerte et d’aspect désactivé ; ni clic ni clavier n’envoie', async () => {
    const user = userEvent.setup();
    const envoyer = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    const formulaire = (enAttente: boolean) => (
      <form onSubmit={envoyer}>
        <Button type="submit" enAttente={enAttente}>Envoyer</Button>
      </form>
    );
    const { rerender } = render(formulaire(false));
    const bouton = screen.getByRole('button');
    await user.click(bouton);
    expect(envoyer).toHaveBeenCalledTimes(1);

    rerender(formulaire(true));
    expect(bouton).toHaveAttribute('aria-disabled', 'true');
    expect(bouton).not.toHaveAttribute('disabled');
    expect(bouton).toHaveFocus();
    expect(bouton).toHaveClass('pointer-events-none', 'opacity-50');
    await user.keyboard('{Enter} ');
    bouton.click();
    expect(envoyer).toHaveBeenCalledTimes(1);

    rerender(formulaire(false));
    expect(bouton).not.toHaveClass('opacity-50');
    await user.keyboard('{Enter}');
    expect(envoyer).toHaveBeenCalledTimes(2);
  });

  it('désactivé pour une autre raison, le bouton garde `disabled`', () => {
    render(<Button disabled enAttente={false}>Envoyer</Button>);
    expect(screen.getByRole('button')).toHaveAttribute('disabled');
  });
});

const DECLENCHEURS: readonly { readonly nom: string; readonly declencheur: (enAttente: boolean) => ReactElement }[] = [
  { nom: 'nu', declencheur: (enAttente) => <DropdownMenuTrigger enAttente={enAttente}>Gestes</DropdownMenuTrigger> },
  { nom: 'qui rend un `Button`', declencheur: (enAttente) => <DropdownMenuTrigger render={<Button enAttente={enAttente} />}>Gestes</DropdownMenuTrigger> },
];

describe.each(DECLENCHEURS)('DropdownMenuTrigger $nom — l’attente d’un geste choisi', ({ declencheur }) => {
  function Menu({ surChoix }: { readonly surChoix: () => void }) {
    const [enAttente, setEnAttente] = useState(false);
    return (
      <>
        <DropdownMenu>
          {declencheur(enAttente)}
          <DropdownMenuContent>
            <DropdownMenuItem onClick={() => { surChoix(); setEnAttente(true); }}>Dupliquer</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <button type="button" onClick={() => setEnAttente(false)}>Répondre</button>
      </>
    );
  }

  it('garde le focus et reste inerte pendant l’envoi, puis se rouvre', async () => {
    const user = userEvent.setup();
    const surChoix = vi.fn();
    render(<Menu surChoix={surChoix} />);
    const bouton = screen.getByRole('button', { name: 'Gestes' });

    await user.tab();
    await user.keyboard('{Enter}');
    await screen.findByRole('menuitem');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('menuitem')).not.toBeInTheDocument());

    expect(surChoix).toHaveBeenCalledTimes(1);
    // Le MÊME élément : un bouton remonté perdrait le focus lui aussi.
    expect(screen.getByRole('button', { name: 'Gestes' })).toBe(bouton);
    expect(bouton).toHaveAttribute('aria-disabled', 'true');
    expect(bouton).not.toHaveAttribute('disabled');
    await waitFor(() => expect(bouton).toHaveFocus());

    await user.keyboard('{Enter} {ArrowDown}');
    await user.click(bouton);
    expect(bouton).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Répondre' }));
    expect(bouton).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(bouton);
    expect(await screen.findByRole('menuitem')).toBeInTheDocument();
  });
});

/** Les composants livrés : `git ls-files` ne rend ni un fichier ignoré, ni une maquette locale (TCK-3093). */
const composants = () =>
  execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src'], { encoding: 'utf8', maxBuffer: 1 << 26 })
    .split('\n')
    .filter((f) => f.endsWith('.tsx') && !f.includes('/__tests__/'))
    .flatMap((f) => {
      try {
        return [{ fichier: f, source: readFileSync(f, 'utf8') }];
      } catch {
        return []; // supprimé, pas encore indexé
      }
    });

describe('relevé des boutons qui perdent le focus', () => {
  it('aucun déclencheur de menu neuf ne porte `disabled` : un envoi se dit par `enAttente`', () => {
    const menus = composants().flatMap(({ fichier, source }) =>
      [...source.matchAll(/<DropdownMenuTrigger\b[\s\S]*?(?=<DropdownMenuContent\b)/g)].map((m) => ({ fichier, texte: m[0] })),
    );
    // Non-vacuité : le relevé voit les huit menus de P306.01.
    expect(menus.filter(({ texte }) => /\benAttente=/.test(texte)).map(({ fichier }) => fichier)).toEqual([
      'src/components/admin/reconciliation/reste/pieces.tsx',
      'src/components/admin/super/radar/collecte/LigneDuSite.tsx',
      'src/components/journee/ARegler.tsx',
      'src/components/messages/InfosDuGroupe.tsx',
      'src/components/property-dashboard/PropertyHeaderActions.tsx',
      'src/components/property-dashboard/PropertyRowActions.tsx',
      'src/components/rapports/alertes/AlertList.tsx',
      'src/components/taches/TableauDeTaches.tsx',
    ]);
    expect(menus.filter(({ texte }) => /\bdisabled=/.test(texte)).map(({ fichier }) => fichier)).toEqual([
      'src/components/admin/AuditTrail.tsx',
      'src/components/messages/composeur/PieceJointeDuComposeur.tsx',
      'src/components/shared/LanguageSwitcher.tsx',
    ]);
  });
});
